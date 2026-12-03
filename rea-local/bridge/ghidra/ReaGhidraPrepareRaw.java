// Selectively adapted from upstream REA f7849cad3fe3bffb207b4dc30f34394978c20297.
import ghidra.app.script.GhidraScript;
import ghidra.program.database.mem.FileBytes;
import ghidra.program.model.address.Address;
import ghidra.program.model.address.AddressSpace;
import ghidra.program.model.lang.Register;
import ghidra.program.model.listing.Program;
import ghidra.program.model.mem.MemoryBlock;
import ghidra.program.model.mem.MemoryBlockSourceInfo;
import java.math.BigInteger;
import java.util.List;

/** Validate the declared raw mapping and seed its independent entry before auto-analysis. */
public final class ReaGhidraPrepareRaw extends GhidraScript {
    @Override
    public void run() throws Exception {
        String[] arguments = getScriptArgs();
        if (arguments.length != 4) {
            throw new IllegalArgumentException(
                "Raw binary preparation requires committed language, load address, entry and file bytes"
            );
        }
        String expectedLanguage = arguments[0];
        if (!currentProgram.getLanguageID().getIdAsString().equals(expectedLanguage) ||
            !currentProgram.getExecutableFormat().equals("Raw Binary")) {
            throw new IllegalArgumentException(
                "Raw binary preparation requires the committed language and BinaryLoader import"
            );
        }
        AddressSpace space = currentProgram.getAddressFactory().getDefaultAddressSpace();
        if (space.isOverlaySpace() || space.getAddressableUnitSize() != 1) {
            throw new IllegalArgumentException("Raw binary preparation requires a byte-addressed default space");
        }
        Address load = address(space, arguments[1]);
        Address entry = address(space, arguments[2]);
        if (!arguments[3].matches("[1-9][0-9]*")) {
            throw new IllegalArgumentException("Raw binary file byte count must be a positive decimal integer");
        }
        long fileBytes = Long.parseLong(arguments[3]);
        Address end = load.addNoWrap(fileBytes - 1);
        if (entry.compareTo(load) < 0 || entry.compareTo(end) > 0) {
            throw new IllegalArgumentException("Raw binary entry lies outside the declared file mapping");
        }
        // BinaryLoader's loaded block base does not rebase the Program image base.
        if (!currentProgram.getImageBase().equals(space.getAddress(0))) {
            throw new IllegalArgumentException("Raw Binary Program image base must remain zero");
        }
        List<FileBytes> sources = currentProgram.getMemory().getAllFileBytes();
        if (sources.size() != 1 || sources.get(0).getFileOffset() != 0 ||
            sources.get(0).getSize() != fileBytes) {
            throw new IllegalArgumentException("Raw binary import requires exactly one complete original file source");
        }
        FileBytes original = sources.get(0);
        MemoryBlockSourceInfo fileMapping = null;
        for (MemoryBlock block : currentProgram.getMemory().getBlocks()) {
            monitor.checkCancelled();
            int backed = 0;
            for (MemoryBlockSourceInfo source : block.getSourceInfos()) {
                monitor.checkCancelled();
                if (source.getFileBytes().isEmpty()) continue;
                backed++;
                if (fileMapping != null || !source.getFileBytes().get().equals(original) ||
                    source.getFileBytesOffset() != 0 || source.getLength() != fileBytes ||
                    !source.getMinAddress().equals(load) || !source.getMaxAddress().equals(end) ||
                    source.getMappedRange().isPresent() || source.getByteMappingScheme().isPresent() ||
                    !block.isInitialized() || !block.isLoaded() || block.isOverlay() ||
                    block.isMapped() || block.getSize() != fileBytes ||
                    !block.getStart().equals(load) || !block.getEnd().equals(end)) {
                    throw new IllegalArgumentException(
                        "Raw binary import must map every original file byte once at the committed load address"
                    );
                }
                fileMapping = source;
            }
            // 6502 has language-defined uninitialized ZERO_PAGE and STACK blocks.
            // They are not file bytes; initialized data without file provenance is refused.
            if ((block.isInitialized() && backed == 0) ||
                (backed != 0 && block.getSourceInfos().size() != 1)) {
                throw new IllegalArgumentException("Raw binary import contains initialized data without one complete source");
            }
        }
        if (fileMapping == null || !fileMapping.contains(entry) ||
            fileMapping.getFileBytesOffset(entry) != entry.subtract(load)) {
            throw new IllegalArgumentException("Raw binary entry does not resolve to its declared original file offset");
        }
        if (expectedLanguage.equals("ARM:LE:32:v7")) {
            requireAlignment(entry, 4);
            // ARMt.pspec already defaults to A32. Do not force decoder context over data.
            Register thumb = currentProgram.getRegister("TMode");
            if (thumb == null || !BigInteger.ZERO.equals(
                currentProgram.getProgramContext().getValue(thumb, entry, false))) {
                throw new IllegalArgumentException("Raw ARM entry requires the committed A32 decoder context");
            }
        } else if (expectedLanguage.equals("AARCH64:LE:64:v8A")) {
            requireAlignment(entry, 4);
        } else if (expectedLanguage.equals("68000:BE:32:default")) {
            requireAlignment(entry, 2);
        }
        monitor.checkCancelled();
        addEntryPoint(entry);
        if (currentProgram.getListing().getInstructionAt(entry) == null && !disassemble(entry)) {
            throw new IllegalStateException("Raw binary entry cannot be decoded as an instruction");
        }
        if (currentProgram.getFunctionManager().getFunctionAt(entry) == null &&
            createFunction(entry, "entry") == null) {
            throw new IllegalStateException("Raw binary entry cannot be created as a function");
        }
        currentProgram.getOptions(Program.PROGRAM_INFO).setBoolean("REA+ raw binary prepared", true);
    }

    private static Address address(AddressSpace space, String source) {
        if (!source.matches("0x[0-9a-fA-F]{1,16}")) {
            throw new IllegalArgumentException("Raw binary addresses must be hexadecimal values of at most 64 bits");
        }
        BigInteger value = new BigInteger(source.substring(2), 16);
        Address address = space.getAddress(value.longValue());
        if (!address.getOffsetAsBigInteger().equals(value)) {
            throw new IllegalArgumentException("Raw binary address exceeds the committed address space");
        }
        return address;
    }

    private static void requireAlignment(Address address, int alignment) {
        if (!address.getOffsetAsBigInteger().mod(BigInteger.valueOf(alignment)).equals(BigInteger.ZERO)) {
            throw new IllegalArgumentException("Raw binary entry violates the committed instruction alignment");
        }
    }
}
