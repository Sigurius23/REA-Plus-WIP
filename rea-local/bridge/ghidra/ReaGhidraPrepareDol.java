// Selectively adapted from upstream REA f7849cad3fe3bffb207b4dc30f34394978c20297.
import ghidra.app.script.GhidraScript;
import ghidra.program.database.mem.FileBytes;
import ghidra.program.model.address.Address;
import ghidra.program.model.address.AddressSpace;
import ghidra.program.model.listing.Program;
import ghidra.program.model.mem.Memory;
import ghidra.program.model.mem.MemoryBlock;
import ghidra.program.model.mem.MemoryBlockSourceInfo;
import java.io.InputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HexFormat;
import java.util.List;

/** Rebuild the private import from a source-checked, domain-owned DOL layout. */
public final class ReaGhidraPrepareDol extends GhidraScript {
    private static final long UINT32_MAX = 0xffffffffL;
    private static final long MEMORY_START = 0x80000000L;
    private static final long MEMORY_END = 0x81800000L;
    // plan + complete 256-byte header + 18 slots + at most 12 BSS gaps + entry.
    private static final int MAX_PLAN_BYTES = 13 + 520 + 18 * 49 + 12 * 30 + 17;
    private record Section(String kind, int index, long fileOffset, long address, long size) {}
    private record Gap(long address, long size) {}
    private record Plan(byte[] header, List<Section> sections, List<Gap> gaps, long entry) {}
    private record SourceBlock(MemoryBlock block, long offset, long size) {}

    @Override
    public void run() throws Exception {
        String[] arguments = getScriptArgs();
        if (arguments.length != 1) {
            throw new IllegalArgumentException("DOL preparation requires one private section-plan path");
        }
        if (!currentProgram.getExecutableFormat().equals("Raw Binary") ||
            !currentProgram.getLanguageID().getIdAsString().equals("PowerPC:BE:32:default") ||
            !currentProgram.getCompilerSpec().getCompilerSpecID().getIdAsString().equals("default")) {
            throw new IllegalArgumentException("DOL preparation requires the fixed PowerPC BE32/default BinaryLoader import");
        }
        AddressSpace space = currentProgram.getAddressFactory().getDefaultAddressSpace();
        if (space.isOverlaySpace() || space.getSize() != 32 || space.getAddressableUnitSize() != 1 ||
            !currentProgram.getImageBase().equals(space.getAddress(0))) {
            throw new IllegalArgumentException("DOL preparation requires a byte-addressed 32-bit default space with image base zero");
        }
        Plan plan = readPlan(Path.of(arguments[0]));
        Memory memory = currentProgram.getMemory();
        List<FileBytes> sources = memory.getAllFileBytes();
        if (sources.size() != 1 || sources.get(0).getFileOffset() != 0 ||
            sources.get(0).getSize() < 256 || sources.get(0).getSize() > UINT32_MAX) {
            throw new IllegalArgumentException("DOL preparation requires one complete source file of 256..0xffffffff bytes");
        }
        FileBytes source = sources.get(0);
        byte[] original = new byte[256];
        byte[] modified = new byte[256];
        monitor.checkCancelled();
        if (source.getOriginalBytes(0, original) != 256 || source.getModifiedBytes(0, modified) != 256 ||
            !Arrays.equals(original, modified) || !Arrays.equals(original, plan.header())) {
            throw new IllegalArgumentException("DOL plan header does not match the original and modified imported header");
        }
        validateLayout(plan, source.getSize());
        List<SourceBlock> blocks = originalBlocks(memory, source, space);
        // The raw loader may partition a large source into contiguous blocks.
        // Remove only the verified complete whole-file mapping, never unrelated memory.
        var oldEntries = currentProgram.getSymbolTable().getExternalEntryPointIterator();
        List<Address> entries = new ArrayList<>();
        while (oldEntries.hasNext()) entries.add(oldEntries.next());
        for (Address entry : entries) currentProgram.getSymbolTable().removeExternalEntryPoint(entry);
        for (SourceBlock block : blocks) {
            monitor.checkCancelled();
            memory.removeBlock(block.block(), monitor);
        }
        for (Section section : plan.sections()) {
            monitor.checkCancelled();
            MemoryBlock block = memory.createInitializedBlock(
                "." + section.kind() + section.index(), space.getAddress(section.address()),
                source, section.fileOffset(), section.size(), false
            );
            block.setRead(true);
            block.setWrite(section.kind().equals("data"));
            block.setExecute(section.kind().equals("text"));
        }
        for (int index = 0; index < plan.gaps().size(); index++) {
            monitor.checkCancelled();
            Gap gap = plan.gaps().get(index);
            MemoryBlock block = memory.createUninitializedBlock(
                ".bss" + index, space.getAddress(gap.address()), gap.size(), false
            );
            block.setRead(true);
            block.setWrite(true);
            block.setExecute(false);
        }
        Address entry = space.getAddress(plan.entry());
        MemoryBlock entryBlock = memory.getBlock(entry);
        if (entryBlock == null || !entryBlock.isInitialized() || !entryBlock.isExecute()) {
            throw new IllegalArgumentException("DOL header entry is not in an initialized executable section");
        }
        addEntryPoint(entry);
        if (currentProgram.getListing().getInstructionAt(entry) == null && !disassemble(entry)) {
            throw new IllegalStateException("DOL header entry cannot be decoded as an instruction");
        }
        if (currentProgram.getFunctionManager().getFunctionAt(entry) == null && createFunction(entry, null) == null) {
            throw new IllegalStateException("DOL header entry cannot be created as a function");
        }
        currentProgram.getOptions(Program.PROGRAM_INFO).setBoolean("REA+ GameCube DOL prepared", true);
    }

    private static Plan readPlan(Path path) throws Exception {
        if (!Files.isRegularFile(path, LinkOption.NOFOLLOW_LINKS)) {
            throw new IllegalArgumentException("DOL plan is not a regular file");
        }
        byte[] bytes;
        try (InputStream input = Files.newInputStream(path, StandardOpenOption.READ, LinkOption.NOFOLLOW_LINKS)) {
            bytes = input.readNBytes(MAX_PLAN_BYTES + 1);
        }
        if (bytes.length > MAX_PLAN_BYTES) {
            throw new IllegalArgumentException("DOL plan exceeds the complete format-derived byte bound");
        }
        String text = StandardCharsets.US_ASCII.newDecoder()
            .onMalformedInput(CodingErrorAction.REPORT).onUnmappableCharacter(CodingErrorAction.REPORT)
            .decode(ByteBuffer.wrap(bytes)).toString();
        if (!text.endsWith("\n")) throw new IllegalArgumentException("DOL plan must end in LF");
        String[] lines = text.substring(0, text.length() - 1).split("\n", -1);
        if (lines.length < 4) throw new IllegalArgumentException("DOL plan is incomplete");
        String[] counts = fields(lines[0], "plan", 4);
        if (!counts[1].equals("3")) throw new IllegalArgumentException("Unsupported DOL plan version");
        int sectionCount = decimal(counts[2], 1, 18);
        int gapCount = decimal(counts[3], 0, 12);
        if (lines.length != sectionCount + gapCount + 3) throw new IllegalArgumentException("DOL plan row count differs from its declaration");
        String[] header = fields(lines[1], "header", 2);
        if (!header[1].matches("[0-9a-f]{512}")) throw new IllegalArgumentException("DOL plan requires all 256 original header bytes");
        List<Section> sections = new ArrayList<>();
        for (int index = 0; index < sectionCount; index++) {
            String[] row = fields(lines[index + 2], "section", 6);
            if (!row[1].equals("text") && !row[1].equals("data")) throw new IllegalArgumentException("Unknown DOL section kind");
            int slot = decimal(row[2], 0, row[1].equals("text") ? 6 : 10);
            sections.add(new Section(row[1], slot, hex(row[3]), hex(row[4]), hex(row[5])));
        }
        List<Gap> gaps = new ArrayList<>();
        for (int index = 0; index < gapCount; index++) {
            String[] row = fields(lines[sectionCount + index + 2], "bss-gap", 3);
            gaps.add(new Gap(hex(row[1]), hex(row[2])));
        }
        String[] entry = fields(lines[lines.length - 1], "entry", 2);
        return new Plan(HexFormat.of().parseHex(header[1]), sections, gaps, hex(entry[1]));
    }

    private static void validateLayout(Plan plan, long fileSize) {
        ByteBuffer header = ByteBuffer.wrap(plan.header()).order(ByteOrder.BIG_ENDIAN);
        int used = 0;
        for (int slot = 0; slot < 18; slot++) {
            if (word(header, slot < 7 ? 0x90 + slot * 4 : 0xac + (slot - 7) * 4) > 0) used++;
        }
        if (used != plan.sections().size()) throw new IllegalArgumentException("DOL plan omits or adds a source header slot");
        int previousSlot = -1;
        boolean entryInText = false;
        for (Section section : plan.sections()) {
            boolean code = section.kind().equals("text");
            int slot = code ? section.index() : section.index() + 7;
            if (slot <= previousSlot) throw new IllegalArgumentException("DOL section slots are duplicated or out of order");
            previousSlot = slot;
            int index = section.index() * 4;
            if (section.fileOffset() != word(header, (code ? 0 : 0x1c) + index) ||
                section.address() != word(header, (code ? 0x48 : 0x64) + index) ||
                section.size() != word(header, (code ? 0x90 : 0xac) + index) || section.size() == 0) {
                throw new IllegalArgumentException("DOL section differs from its original header slot");
            }
            if (section.fileOffset() < 256 || section.fileOffset() + section.size() > fileSize) {
                throw new IllegalArgumentException("DOL section exceeds the imported file or overlaps its header");
            }
            requireMemoryRange(section.address(), section.size());
            if (code && plan.entry() >= section.address() && plan.entry() < section.address() + section.size()) entryInText = true;
        }
        for (int left = 0; left < plan.sections().size(); left++) {
            Section a = plan.sections().get(left);
            for (Section b : plan.sections().subList(left + 1, plan.sections().size())) {
                if (overlap(a.address(), a.size(), b.address(), b.size()) ||
                    overlap(a.fileOffset(), a.size(), b.fileOffset(), b.size())) {
                    throw new IllegalArgumentException("DOL sections overlap in memory or file ranges");
                }
            }
        }
        if (plan.entry() != word(header, 0xe0) || plan.entry() % 4 != 0 || !entryInText) {
            throw new IllegalArgumentException("DOL plan entry differs from its aligned source text entry");
        }
        validateBss(plan, word(header, 0xd8), word(header, 0xdc));
    }

    private static void validateBss(Plan plan, long start, long size) {
        if (size > 0) requireMemoryRange(start, size);
        long coveredData = 0;
        for (Section section : plan.sections()) {
            if (!overlap(start, size, section.address(), section.size())) continue;
            if (section.kind().equals("text")) throw new IllegalArgumentException("DOL BSS overlaps text");
            coveredData += Math.min(start + size, section.address() + section.size()) - Math.max(start, section.address());
        }
        long coveredGaps = 0;
        long previousEnd = start;
        for (Gap gap : plan.gaps()) {
            if (gap.size() == 0 || gap.address() < previousEnd || gap.address() < start || gap.address() + gap.size() > start + size) {
                throw new IllegalArgumentException("DOL BSS gaps are empty, overlapping, unordered or out of range");
            }
            for (Section section : plan.sections()) {
                if (overlap(gap.address(), gap.size(), section.address(), section.size())) {
                    throw new IllegalArgumentException("DOL BSS gap overlaps a loaded section");
                }
            }
            coveredGaps += gap.size();
            previousEnd = gap.address() + gap.size();
        }
        // Independent coverage check, not a second BSS-gap subtraction policy.
        if (coveredData + coveredGaps != size) throw new IllegalArgumentException("DOL BSS plan does not cover exactly its declared non-data range");
    }

    private List<SourceBlock> originalBlocks(Memory memory, FileBytes file, AddressSpace space) throws Exception {
        List<SourceBlock> result = new ArrayList<>();
        for (MemoryBlock block : memory.getBlocks()) {
            monitor.checkCancelled();
            List<MemoryBlockSourceInfo> sources = block.getSourceInfos();
            int backed = 0;
            for (MemoryBlockSourceInfo source : sources) {
                if (source.getFileBytes().isEmpty()) continue;
                backed++;
                long offset = source.getFileBytesOffset();
                if (sources.size() != 1 || !source.getFileBytes().get().equals(file) || offset < 0 ||
                    source.getLength() != block.getSize() || !source.getMinAddress().equals(block.getStart()) ||
                    !source.getMaxAddress().equals(block.getEnd()) || source.getMappedRange().isPresent() ||
                    source.getByteMappingScheme().isPresent() || !block.isInitialized() || !block.isLoaded() ||
                    block.isOverlay() || block.isMapped() || !block.getStart().equals(space.getAddress(offset))) {
                    throw new IllegalArgumentException("DOL import is not the complete direct original-file mapping");
                }
                result.add(new SourceBlock(block, offset, source.getLength()));
            }
            if (backed == 0 && block.isInitialized()) throw new IllegalArgumentException("DOL import contains initialized data without file provenance");
        }
        result.sort(Comparator.comparingLong(SourceBlock::offset));
        long cursor = 0;
        for (SourceBlock block : result) {
            if (block.offset() != cursor) throw new IllegalArgumentException("DOL whole-file import contains a gap or duplicate");
            cursor += block.size();
        }
        if (cursor != file.getSize()) throw new IllegalArgumentException("DOL whole-file import does not cover every source byte");
        return result;
    }

    private static String[] fields(String line, String kind, int count) {
        String[] fields = line.split(" ", -1);
        if (fields.length != count || !fields[0].equals(kind)) throw new IllegalArgumentException("Malformed DOL " + kind + " row");
        return fields;
    }

    private static int decimal(String source, int minimum, int maximum) {
        if (!source.matches("0|[1-9][0-9]?")) throw new IllegalArgumentException("DOL count/index is not canonical decimal");
        int value = Integer.parseInt(source);
        if (value < minimum || value > maximum) throw new IllegalArgumentException("DOL count/index exceeds the format slot bound");
        return value;
    }

    private static long hex(String source) {
        if (!source.matches("0x(?:0|[1-9a-f][0-9a-f]{0,7})")) throw new IllegalArgumentException("DOL coordinate is not canonical uint32 hex");
        return Long.parseLong(source.substring(2), 16);
    }

    private static long word(ByteBuffer source, int offset) {
        return Integer.toUnsignedLong(source.getInt(offset));
    }

    private static void requireMemoryRange(long address, long size) {
        if (size <= 0 || address < MEMORY_START || address + size > MEMORY_END) {
            throw new IllegalArgumentException("DOL range is outside the qualified cached MEM1 window");
        }
    }

    private static boolean overlap(long left, long leftSize, long right, long rightSize) {
        return leftSize > 0 && rightSize > 0 && left < right + rightSize && right < left + leftSize;
    }
}
