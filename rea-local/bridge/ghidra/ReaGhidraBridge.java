// REA+'s packaged, read-only Ghidra headless bridge.
// @category REA+

import java.io.BufferedReader;
import java.io.BufferedWriter;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.math.BigInteger;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.StandardProtocolFamily;
import java.net.UnixDomainSocketAddress;
import java.nio.channels.Channels;
import java.nio.channels.ServerSocketChannel;
import java.nio.channels.SocketChannel;
import java.nio.charset.StandardCharsets;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.StandardOpenOption;
import java.nio.file.attribute.PosixFilePermissions;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.ArrayDeque;
import java.util.TreeSet;
import java.util.Comparator;
import java.util.HashSet;
import java.util.IdentityHashMap;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.regex.Pattern;
import java.util.regex.PatternSyntaxException;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonNull;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;

import ghidra.app.cmd.function.ApplyFunctionSignatureCmd;
import ghidra.app.cmd.function.FunctionRenameOption;
import ghidra.program.model.data.ParameterDefinition;
import ghidra.program.model.listing.FunctionSignature;
import ghidra.app.util.headless.HeadlessScript;
import ghidra.app.util.cparser.C.CParser;
import ghidra.program.model.data.CategoryPath;
import ghidra.program.model.data.DataTypeManager;
import ghidra.program.model.data.DataTypeConflictHandler;
import ghidra.program.model.data.FunctionDefinitionDataType;
import ghidra.app.util.PseudoDisassembler;
import ghidra.app.decompiler.DecompInterface;
import ghidra.app.decompiler.DecompileOptions;
import ghidra.app.decompiler.DecompileResults;
import ghidra.app.decompiler.DecompiledFunction;
import ghidra.app.decompiler.ClangCaseToken;
import ghidra.app.decompiler.ClangNode;
import ghidra.framework.Application;
import ghidra.program.model.address.Address;
import ghidra.program.model.address.AddressIterator;
import ghidra.program.model.address.AddressSet;
import ghidra.program.model.address.AddressSetView;
import ghidra.program.model.address.AddressSpace;
import ghidra.program.model.address.AddressRange;
import ghidra.program.model.address.AddressRangeIterator;
import ghidra.program.model.block.BasicBlockModel;
import ghidra.program.model.block.CodeBlock;
import ghidra.program.model.block.CodeBlockIterator;
import ghidra.program.model.block.CodeBlockReference;
import ghidra.program.model.block.CodeBlockReferenceIterator;
import ghidra.program.model.data.StringDataInstance;
import ghidra.program.model.data.DataType;
import ghidra.program.model.lang.Register;
import ghidra.program.model.scalar.Scalar;
import ghidra.program.model.listing.CommentType;
import ghidra.program.model.listing.Data;
import ghidra.program.model.listing.DataIterator;
import ghidra.program.model.listing.Function;
import ghidra.program.model.listing.FunctionIterator;
import ghidra.program.model.listing.Instruction;
import ghidra.program.model.listing.InstructionIterator;
import ghidra.program.model.listing.FunctionManager;
import ghidra.program.model.listing.Variable;
import ghidra.program.model.mem.MemoryBlock;
import ghidra.program.model.mem.MemoryBlockSourceInfo;
import ghidra.program.database.mem.FileBytes;
import ghidra.program.model.address.SegmentedAddress;
import ghidra.program.model.reloc.Relocation;
import java.io.ByteArrayOutputStream;
import ghidra.program.model.symbol.Namespace;
import ghidra.program.model.symbol.RefType;
import ghidra.program.model.symbol.Reference;
import ghidra.program.model.symbol.ReferenceIterator;
import ghidra.program.model.symbol.SourceType;
import ghidra.program.model.symbol.Symbol;
import ghidra.program.model.symbol.SymbolIterator;
import ghidra.program.model.symbol.SymbolTable;
import ghidra.program.model.pcode.FunctionPrototype;
import ghidra.program.model.pcode.HighFunction;
import ghidra.program.model.pcode.HighParam;
import ghidra.program.model.pcode.HighSymbol;
import ghidra.program.model.pcode.JumpTable;
import ghidra.program.model.pcode.PcodeOp;
import ghidra.program.model.pcode.PcodeOpAST;
import ghidra.program.model.pcode.PcodeBlock;
import ghidra.program.model.pcode.PcodeBlockBasic;
import ghidra.program.model.pcode.Varnode;
import ghidra.program.model.pcode.VarnodeAST;

public final class ReaGhidraBridge extends HeadlessScript {
    private final Map<FileBytes, Boolean> targetSourceIdentity = new IdentityHashMap<>();
    private String admittedTargetSha256;
    private long byteSearchInitialModification;
    private static final int MAX_HIGH_PCODE_OPS = 3000;
    private static final int MAX_HIGH_PCODE_INPUTS_PER_OP = 64;
    private static final int MAX_HIGH_PCODE_DEF_USE_EDGES = 12000;
    private static final Gson GSON = new GsonBuilder().serializeNulls().create();
    private static final Set<String> DESCRIPTOR_KEYS = Set.of(
        "transport",
        "endpoint_path",
        "token",
        "run_id",
        "target_sha256",
        "provider_version",
        "profile_digest"
    );
    private static final Set<String> REQUEST_KEYS = Set.of(
        "id",
        "token",
        "method",
        "params"
    );
    private static final String[] CAPABILITIES = {
        "annotate_native_function",
        "define_native_data_types",
        "set_address_name",
        "set_addresses_names",
        "inspect_native_load_image",
        "read_bytes",
        "search_bytes",
        "search_instructions",
        "address_to_file_offset",
        "ping",
        "shutdown",
        "address_name",
        "list_documents",
        "list_names",
        "list_procedures",
        "list_segments",
        "list_strings",
        "procedure_address",
        "resolve_containing_procedure",
        "search_procedures",
        "search_strings",
        "analyze_function",
        "procedure_assembly",
        "procedure_callees",
        "procedure_callers",
        "procedure_info",
        "procedure_pseudo_code",
        "read_function_instructions",
        "inspect_native_instruction",
        "inspect_native_data_type",
        "resolve_native_call_targets",
        "procedure_references",
        "xrefs"
    };

    private List<InventoryItem> nameInventory;
    private List<FunctionEntry> procedureInventory;
    private List<InventoryItem> stringInventory;
    private DecompInterface decompiler;
    private Path checkpointDirectory;
    private boolean originalAnalysisComplete;
    private String projectIdentityFailure;
    private boolean projectIdentityUnavailable;
    private final ReaGhidraExtensions analysisExtensions = new ReaGhidraExtensions();
    private ReaGhidraSwiftEnumSwitches swiftEnumSwitches;
    private ReaGhidraSwiftErrorCalls swiftErrorCalls;
    private ReaGhidraRuntimeCalls runtimeCalls;
    private static AddressSpace sessionDefaultAddressSpace;

    @Override
    public void run() throws Exception {
        String[] arguments = getScriptArgs();
        if (arguments.length != 1) {
            throw new IllegalArgumentException("REA+ bridge requires one session descriptor");
        }
        Path descriptorPath = Path.of(arguments[0]);
        SessionDescriptor descriptor = readDescriptor(descriptorPath);
        admittedTargetSha256 = descriptor.targetSha256;
        checkpointDirectory = descriptorPath.toAbsolutePath().normalize().getParent();
        if (descriptor.checkpointEnabled && (descriptor.existingProject || !descriptor.transport.equals("unix-socket")))
            throw new IllegalArgumentException("Checkpoints require an owned Unix native import");
        // Windows retains a native immutable bearer descriptor lease until
        // runtime_close; POSIX removes it after this read. Normal cleanup removes
        // the Windows file, while abrupt owner death can leave private residue.
        // Its protected runtime DACL also protects the bearer token while the
        // bridge is running. POSIX keeps its existing consume-and-delete flow.
        if (!isWindowsHost()) {
            Files.deleteIfExists(descriptorPath);
        }
        if (currentProgram == null) {
            throw new IllegalStateException("REA+ bridge requires an imported program");
        }
        sessionDefaultAddressSpace =
            currentProgram.getAddressFactory().getDefaultAddressSpace();
        if (currentProgram.getExecutableFormat().equals("Raw Binary")) {
            boolean dosCom = currentProgram.getLanguageID().getIdAsString().equals("x86:LE:16:Real Mode");
            boolean dol = currentProgram.getLanguageID().getIdAsString().equals("PowerPC:BE:32:default") &&
                currentProgram.getCompilerSpec().getCompilerSpecID().getIdAsString().equals("default");
            String preparation = dosCom ? "REA+ DOS COM prepared" :
                dol ? "REA+ GameCube DOL prepared" : "REA+ raw binary prepared";
            if (!currentProgram.getOptions(ghidra.program.model.listing.Program.PROGRAM_INFO)
                    .getBoolean(preparation, false)) {
                throw new IllegalStateException(dosCom ?
                    "REA+ DOS COM entry/context preparation failed" :
                    dol ? "REA+ DOL section/BSS/entry preparation failed" :
                    "REA+ raw binary mapping/entry preparation failed");
            }
        }
        if (!Application.getApplicationVersion().equals(descriptor.providerVersion)) {
            throw new IllegalStateException("Ghidra provider version does not match the session");
        }
        String importedSha256 = currentProgram.getExecutableSHA256();
        if (importedSha256 == null ||
            !constantTimeEquals(
                importedSha256.toLowerCase(Locale.ROOT),
                descriptor.targetSha256
            )) {
            if (descriptor.existingProject) {
                projectIdentityUnavailable = importedSha256 == null || !importedSha256.matches("(?i)[0-9a-f]{64}");
                projectIdentityFailure = projectIdentityUnavailable
                    ? "Saved Program executable SHA-256 is unavailable or invalid: observed " + importedSha256
                    : "Saved Program executable SHA-256 does not match the supplied target: expected " + descriptor.targetSha256 + ", observed " + importedSha256;
                end(false);
                serve(descriptor);
                return;
            }
            throw new IllegalStateException(
                "Ghidra imported-byte digest does not match the admitted target"
            );
        }
        originalAnalysisComplete = !analysisTimeoutOccurred();
        if (descriptor.checkpointEnabled) {
            var info = currentProgram.getOptions(ghidra.program.model.listing.Program.PROGRAM_INFO);
            if (descriptor.restoredAnalysisComplete != null) {
                if (!info.contains("REA+ checkpoint original analysis complete") ||
                    info.getBoolean("REA+ checkpoint original analysis complete", false) != descriptor.restoredAnalysisComplete)
                    throw new IllegalStateException("Checkpoint original analysis state does not match its manifest");
                originalAnalysisComplete = descriptor.restoredAnalysisComplete;
            } else {
                info.setBoolean("REA+ checkpoint original analysis complete", originalAnalysisComplete);
            }
        }
        // GhidraScript wraps run() in a transaction. End it before serving so
        // each edit owns a real outer transaction and can roll back immediately.
        end(true);
        try {
            if (!descriptor.transport.equals("unix-socket") && descriptor.analysisExtensions.size() > 0)
                throw new IOException("Windows Ghidra P0 does not admit metadata recovery or database mutation.");
            analysisExtensions.analyze(descriptor.analysisExtensions, currentProgram, monitor);
            // Windows P0 retains its no-database-mutation authority. On other
            // hosts this is source-immutable analysis, completed before serving.
            if (descriptor.transport.equals("unix-socket") && descriptor.restoredAnalysisComplete == null) {
                swiftEnumSwitches = new ReaGhidraSwiftEnumSwitches(currentProgram, monitor);
                swiftEnumSwitches.analyze();
                println(swiftEnumSwitches.summary());
            }
            initializeDecompiler();
            byteSearchInitialModification = currentProgram.getModificationNumber();
            serve(descriptor);
        }
        finally {
            if (decompiler != null) {
                decompiler.dispose();
                decompiler = null;
            }
            try {
                if (swiftErrorCalls != null) swiftErrorCalls.close();
            } finally {
                analysisExtensions.close();
            }
        }
    }

    private void serve(SessionDescriptor descriptor) throws Exception {
        if (descriptor.transport.equals("unix-socket")) {
            serveUnixSocket(descriptor);
            return;
        }
        if (descriptor.transport.equals("authenticated-loopback-tcp")) {
            serveLoopbackTcp(descriptor);
            return;
        }
        throw new IllegalArgumentException("REA+ bridge transport is invalid");
    }

    private void serveUnixSocket(SessionDescriptor descriptor) throws Exception {
        Path socketPath = Path.of(descriptor.endpointPath);
        Files.deleteIfExists(socketPath);
        try (ServerSocketChannel server = ServerSocketChannel.open(StandardProtocolFamily.UNIX)) {
            server.bind(UnixDomainSocketAddress.of(socketPath));
            Files.setPosixFilePermissions(socketPath, PosixFilePermissions.fromString("rw-------"));
            acceptClient(server, descriptor);
        }
        finally {
            Files.deleteIfExists(socketPath);
        }
    }

    private void serveLoopbackTcp(SessionDescriptor descriptor) throws Exception {
        Path endpointPath = Path.of(descriptor.endpointPath);
        Path pendingPath = endpointPath.resolveSibling(endpointPath.getFileName() + ".pending");
        Files.deleteIfExists(endpointPath);
        Files.deleteIfExists(pendingPath);
        try (ServerSocketChannel server = ServerSocketChannel.open()) {
            server.bind(new InetSocketAddress(InetAddress.getByName("127.0.0.1"), 0));
            InetSocketAddress address = (InetSocketAddress) server.getLocalAddress();
            JsonObject endpoint = new JsonObject();
            endpoint.addProperty("host", "127.0.0.1");
            endpoint.addProperty("port", address.getPort());
            // The Windows native reader refuses a file while a writer still
            // owns it. Closing CREATE_NEW publishes the complete record without
            // requesting rename rights on the retained private directory guard.
            Files.writeString(
                isWindowsHost() ? endpointPath : pendingPath,
                GSON.toJson(endpoint) + "\n",
                StandardCharsets.UTF_8,
                StandardOpenOption.CREATE_NEW,
                StandardOpenOption.WRITE
            );
            if (!isWindowsHost()) {
                try {
                    Files.move(pendingPath, endpointPath, StandardCopyOption.ATOMIC_MOVE);
                }
                catch (AtomicMoveNotSupportedException exception) {
                    Files.move(pendingPath, endpointPath);
                }
            }
            acceptClient(server, descriptor);
        }
        finally {
            Files.deleteIfExists(pendingPath);
            Files.deleteIfExists(endpointPath);
        }
    }

    private static boolean isWindowsHost() {
        return System.getProperty("os.name", "").startsWith("Windows");
    }

    private void acceptClient(
            ServerSocketChannel server,
            SessionDescriptor descriptor) throws Exception {
        try (SocketChannel client = server.accept();
             BufferedReader reader = new BufferedReader(
                 Channels.newReader(client, StandardCharsets.UTF_8)
             );
             BufferedWriter writer = new BufferedWriter(
                 Channels.newWriter(client, StandardCharsets.UTF_8)
             )) {
            serveClient(descriptor, reader, writer);
        }
    }

    private void serveClient(
            SessionDescriptor descriptor,
            BufferedReader reader,
            BufferedWriter writer) throws Exception {
        while (true) {
            String line = reader.readLine();
            if (line == null) {
                return;
            }
            Request request;
            try {
                request = parseRequest(line, descriptor.token);
            }
            catch (RuntimeException exception) {
                writeFailure(writer, 1, "invalid_request", "Bridge request is invalid");
                return;
            }
            try {
                if (request.method.equals("shutdown")) {
                    requireKeys(request.params, Set.of());
                    JsonObject result = new JsonObject();
                    result.addProperty("shutdown", true);
                    result.addProperty("project_ephemeral", true);
                    writeSuccess(writer, request.id, result);
                    return;
                }
                writeSuccess(writer, request.id, handleRequest(request, descriptor));
            }
            catch (RequestFailure failure) {
                writeFailure(writer, request.id, failure.code, failure.getMessage());
            }
            catch (Exception exception) {
                writeFailure(
                    writer,
                    request.id,
                    isDiskExhaustion(exception) ? "disk_exhausted" : "bridge_exception",
                    exception.getClass().getSimpleName() + ": " + safeMessage(exception)
                );
            }
        }
    }

    /** Preserve a positive native capacity signal at the exception owner. */
    private static boolean isDiskExhaustion(Exception failure) {
        Map<Throwable, Boolean> seen = new IdentityHashMap<>();
        for (Throwable cause = failure; cause != null && seen.put(cause, true) == null; cause = cause.getCause()) {
            if (cause instanceof java.nio.file.FileSystemException file &&
                "No space left on device".equals(file.getReason())) return true;
            if (cause instanceof java.io.FileNotFoundException && cause.getMessage() != null &&
                cause.getMessage().endsWith(" (No space left on device)")) return true;
            if (cause instanceof IOException && "No space left on device".equals(cause.getMessage())) return true;
        }
        return false;
    }

    private JsonElement handleRequest(Request request, SessionDescriptor descriptor)
            throws Exception {
        if (projectIdentityFailure != null)
            throw new RequestFailure(projectIdentityUnavailable ? "selected_project_identity_unavailable" : "selected_project_target_mismatch", projectIdentityFailure);
        if (request.method.equals("ping")) {
            requireKeys(request.params, Set.of());
            return sessionInfo(descriptor);
        }
        if (request.method.equals("checkpoint_program")) {
            if (!descriptor.checkpointEnabled) throw new RequestFailure("method_unavailable", "Checkpoint export was not selected");
            requireKeys(request.params, Set.of("path"));
            Path output = Path.of(requireString(request.params, "path")).toAbsolutePath().normalize();
            if (!output.getParent().equals(checkpointDirectory) ||
                !output.getFileName().toString().matches("checkpoint-[0-9a-f-]{36}\\.gzf") || Files.exists(output, LinkOption.NOFOLLOW_LINKS))
                throw new RequestFailure("invalid_parameters", "Checkpoint export requires a fresh owned runtime path");
            currentProgram.saveToPackedFile(output.toFile(), monitor);
            JsonObject saved = new JsonObject(); saved.addProperty("saved", true); saved.addProperty("path", output.toString()); return saved;
        }
        if (!descriptor.existingProject && !originalAnalysisComplete && descriptor.analysisTimeoutSeconds == null) {
            throw new RequestFailure(
                "analysis_incomplete",
                "Ghidra auto-analysis did not complete for this Program"
            );
        }
        return switch (request.method) {
            case "inspect_native_load_image" -> inspectNativeLoadImage(request.params);
            case "read_bytes" -> readMemoryBytes(request.params);
            case "search_bytes" -> searchMemoryBytes(request.params, descriptor);
            case "search_instructions" -> searchInstructions(request.params, descriptor);
            case "address_to_file_offset" -> addressToFileOffset(request.params);
            case "address_name" -> addressName(request.params);
            case "list_documents" -> listDocuments(request.params);
            case "list_names" -> listNames(request.params);
            case "list_procedures" -> listProcedures(request.params);
            case "list_segments" -> listSegments(request.params);
            case "list_strings" -> listStrings(request.params);
            case "procedure_address" -> procedureAddress(request.params);
            case "procedure_assembly" -> procedureAssembly(request.params);
            case "procedure_callees" -> procedureCalls(request.params, false);
            case "procedure_callers" -> procedureCalls(request.params, true);
            case "procedure_info" -> procedureInfo(request.params);
            case "procedure_pseudo_code" -> procedurePseudocode(request.params);
            case "read_function_instructions" -> readFunctionInstructions(request.params);
            case "procedure_references" -> procedureReferences(request.params);
            case "resolve_containing_procedure" -> containingProcedure(request.params);
            case "search_procedures" -> search(request.params, true);
            case "search_strings" -> search(request.params, false);
            case "inspect_native_data_type" -> inspectNativeDataType(request.params);
            case "inspect_native_instruction" -> inspectNativeInstruction(request.params, true);
            case "resolve_native_call_targets" -> resolveNativeCallTargets(request.params);
            case "xrefs" -> xrefs(request.params);
            case "analyze_function" -> {
                FunctionAnalysisObservation observation = analyzeFunctionObservation(request.params);
                yield functionObservation(observation.dossier(), observation.limitations());
            }
            case "set_address_name", "set_addresses_names" -> {
                if (descriptor.existingProject || !descriptor.transport.equals("unix-socket"))
                    throw new RequestFailure("method_unavailable", "Windows P0 does not admit database mutation");
                yield request.method.equals("set_address_name")
                    ? setAddressName(request.params) : setAddressesNames(request.params);
            }
            case "annotate_native_function", "define_native_data_types" -> {
                if (descriptor.existingProject || !descriptor.transport.equals("unix-socket"))
                    throw new RequestFailure("method_unavailable", "Windows P0 does not admit database mutation");
                yield request.method.equals("annotate_native_function")
                    ? annotateNativeFunction(request.params) : defineNativeDataTypes(request.params);
            }
            default -> throw new RequestFailure(
                "method_unavailable",
                "Bridge method is unavailable"
            );
        };
    }

    private JsonObject sessionInfo(SessionDescriptor descriptor) throws Exception {
        boolean timedOut = !originalAnalysisComplete;
        JsonObject provider = new JsonObject();
        provider.addProperty("id", "ghidra");
        provider.addProperty("version", Application.getApplicationVersion());

        JsonObject target = new JsonObject();
        target.addProperty("name", currentProgram.getName());
        target.addProperty("language_id", currentProgram.getLanguageID().getIdAsString());
        target.addProperty(
            "compiler_spec_id",
            currentProgram.getCompilerSpec().getCompilerSpecID().getIdAsString()
        );
        target.addProperty("image_base", canonicalAddress(currentProgram.getImageBase()));
        target.addProperty(
            "default_address_space",
            currentProgram.getAddressFactory().getDefaultAddressSpace().getName()
        );
        target.addProperty("sha256", descriptor.targetSha256);

        JsonObject result = new JsonObject();
        result.addProperty("name", "REA+ Ghidra bridge");
        result.addProperty("run_id", descriptor.runId);
        result.addProperty("profile_digest", descriptor.profileDigest);
        result.add("provider", provider);
        boolean readOnly = descriptor.existingProject || !descriptor.transport.equals("unix-socket");
        result.addProperty("read_only", readOnly);
        if (descriptor.existingProject) {
            result.add("analysis_complete", JsonNull.INSTANCE);
            result.add("analysis_timed_out", JsonNull.INSTANCE);
            result.addProperty("existing_project", true);
        } else {
            result.addProperty("analysis_complete", !timedOut);
            result.addProperty("analysis_timed_out", timedOut);
        }
        if (descriptor.analysisTimeoutSeconds != null)
            result.addProperty("analysis_timeout_seconds", descriptor.analysisTimeoutSeconds);
        result.add("capabilities", GSON.toJsonTree(
            java.util.Arrays.stream(CAPABILITIES)
                .filter(value -> !readOnly || !(value.equals("annotate_native_function") || value.equals("define_native_data_types")
                    || value.equals("set_address_name") || value.equals("set_addresses_names")))
                .toArray(String[]::new)
        ));
        result.add("target", target);
        JsonArray extensions = analysisExtensions.reports();
        if (extensions.size() > 0) result.add("analysis_extensions", extensions);
        // Written by ReaGhidraApplySeeds before auto-analysis; REA+ checks it
        // against the committed profile.
        String seeds = currentProgram.getOptions(ghidra.program.model.listing.Program.PROGRAM_INFO)
            .getString("REA+ analysis seeds", null);
        if (seeds != null) result.add("analysis_seeds", JsonParser.parseString(seeds));
        return result;
    }

    private static String bytesHex(byte[] bytes) {
        return java.util.HexFormat.of().formatHex(bytes);
    }

    private String hashFileBytes(FileBytes source, boolean modified) throws Exception {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        byte[] chunk = new byte[65536];
        for (long offset = 0; offset < source.getSize();) {
            monitor.checkCancelled();
            int length = (int) Math.min(chunk.length, source.getSize() - offset);
            int read = modified
                ? source.getModifiedBytes(offset, chunk, 0, length)
                : source.getOriginalBytes(offset, chunk, 0, length);
            if (read != length) throw new IOException("Incomplete FileBytes read at " + offset);
            digest.update(chunk, 0, read);
            offset += read;
        }
        return bytesHex(digest.digest());
    }

    private String hashMemory(Address start, long length) throws Exception {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        byte[] chunk = new byte[65536];
        for (long offset = 0; offset < length;) {
            monitor.checkCancelled();
            int count = (int) Math.min(chunk.length, length - offset);
            int read = currentProgram.getMemory().getBytes(start.add(offset), chunk, 0, count);
            if (read != count) throw new IOException("Incomplete memory read at " + start.add(offset));
            digest.update(chunk, 0, read);
            offset += read;
        }
        return bytesHex(digest.digest());
    }

    private JsonObject inspectNativeLoadImage(JsonObject params) throws Exception {
        requireKeys(params, Set.of());
        JsonObject result = new JsonObject();
        JsonArray recovery = analysisExtensions.inspectImage();
        if (recovery.size() > 0) result.add("metadata_recovery", recovery);
        result.addProperty("executable_format", currentProgram.getExecutableFormat());
        result.addProperty("language_id", currentProgram.getLanguageID().getIdAsString());
        result.addProperty("compiler_spec_id", currentProgram.getCompilerSpec().getCompilerSpecID().getIdAsString());
        result.addProperty("image_base", canonicalAddress(currentProgram.getImageBase()));
        result.addProperty("default_address_space", sessionDefaultAddressSpace.getName());
        List<FileBytes> files = currentProgram.getMemory().getAllFileBytes();
        JsonArray sources = new JsonArray();
        for (FileBytes file : files) {
            JsonObject source = new JsonObject();
            source.addProperty("name", file.getFilename());
            source.addProperty("size", file.getSize());
            source.addProperty("original_sha256", hashFileBytes(file, false));
            source.addProperty("modified_sha256", hashFileBytes(file, true));
            sources.add(source);
        }
        result.add("source_files", sources);
        JsonArray mappings = new JsonArray();
        for (MemoryBlock block : currentProgram.getMemory().getBlocks()) {
            for (MemoryBlockSourceInfo source : block.getSourceInfos()) {
                monitor.checkCancelled();
                JsonObject mapping = new JsonObject();
                mapping.addProperty("block", block.getName());
                mapping.addProperty("start", canonicalAddress(source.getMinAddress()));
                mapping.addProperty("end", canonicalAddress(source.getMaxAddress()));
                mapping.addProperty("address_space", source.getMinAddress().getAddressSpace().getName());
                mapping.addProperty("initialized", block.isInitialized());
                mapping.addProperty("loaded", block.isLoaded());
                mapping.addProperty("overlay", block.isOverlay());
                mapping.addProperty("readable", block.isRead());
                mapping.addProperty("writable", block.isWrite());
                mapping.addProperty("executable", block.isExecute());
                mapping.addProperty("length", source.getLength());
                FileBytes backing = source.getFileBytes().orElse(null);
                int sourceIndex = backing == null ? -1 : files.indexOf(backing);
                if (sourceIndex < 0) mapping.add("source_file_index", JsonNull.INSTANCE);
                else mapping.addProperty("source_file_index", sourceIndex);
                long offset = source.getFileBytesOffset();
                if (offset < 0) mapping.add("file_offset", JsonNull.INSTANCE);
                else mapping.addProperty("file_offset", offset);
                if (block.isInitialized()) mapping.addProperty("sha256", hashMemory(source.getMinAddress(), source.getLength()));
                else mapping.add("sha256", JsonNull.INSTANCE);
                mappings.add(mapping);
            }
        }
        result.add("mappings", mappings);
        JsonArray relocations = new JsonArray();
        Iterator<Relocation> iterator = currentProgram.getRelocationTable().getRelocations();
        while (iterator.hasNext()) {
            monitor.checkCancelled();
            Relocation relocation = iterator.next();
            Address location = relocation.getAddress();
            JsonObject row = new JsonObject();
            row.addProperty("address", canonicalAddress(location));
            if (location instanceof SegmentedAddress segmented) {
                row.addProperty("segment", segmented.getSegment());
                row.addProperty("offset", segmented.getSegmentOffset());
            } else {
                row.add("segment", JsonNull.INSTANCE);
                row.add("offset", JsonNull.INSTANCE);
            }
            row.addProperty("status", relocation.getStatus().toString());
            row.addProperty("type", relocation.getType());
            row.add("values", GSON.toJsonTree(relocation.getValues() == null ? new long[0] : relocation.getValues()));
            byte[] original = relocation.getBytes();
            row.add("original_bytes_hex", original == null ? JsonNull.INSTANCE : GSON.toJsonTree(bytesHex(original)));
            if (original != null && original.length > 0) {
                byte[] memory = new byte[original.length];
                int read = currentProgram.getMemory().getBytes(location, memory);
                row.add("memory_bytes_hex", read == memory.length ? GSON.toJsonTree(bytesHex(memory)) : JsonNull.INSTANCE);
            } else row.add("memory_bytes_hex", JsonNull.INSTANCE);
            relocations.add(row);
        }
        result.add("relocations", relocations);
        List<Address> entries = new ArrayList<>();
        var entryIterator = currentProgram.getSymbolTable().getExternalEntryPointIterator();
        while (entryIterator.hasNext()) entries.add(entryIterator.next());
        entries.sort(Address::compareTo);
        JsonArray entryPoints = new JsonArray();
        for (Address entry : entries) entryPoints.add(canonicalAddress(entry));
        result.add("entry_points", entryPoints);
        JsonArray contexts = new JsonArray();
        for (Address entry : entries) {
            JsonObject context = new JsonObject();
            context.addProperty("address", canonicalAddress(entry));
            JsonArray registers = new JsonArray();
            for (String name : new String[] { "CS", "DS", "ES", "SS", "TMode" }) {
                Register register = currentProgram.getRegister(name);
                if (register == null) continue;
                JsonObject row = new JsonObject();
                row.addProperty("name", name);
                BigInteger value = currentProgram.getProgramContext().getValue(register, entry, false);
                row.add("value_hex", value == null ? JsonNull.INSTANCE : GSON.toJsonTree("0x" + value.toString(16)));
                registers.add(row);
            }
            context.add("registers", registers);
            contexts.add(context);
        }
        result.add("entry_context", contexts);
        return result;
    }

    private JsonObject readMemoryBytes(JsonObject params) throws Exception {
        requireKeys(params, Set.of("document", "address", "length"));
        requireDocument(params);
        Address start = requireAddress(params, "address");
        JsonElement requested = params.get("length");
        long length;
        try {
            if (requested == null || !requested.isJsonPrimitive() || !requested.getAsJsonPrimitive().isNumber())
                throw new IllegalArgumentException();
            length = requested.getAsBigDecimal().longValueExact();
            if (length < 1 || length > 9007199254740991L) throw new IllegalArgumentException();
        } catch (RuntimeException failure) {
            throw new RequestFailure("invalid_request", "Byte length must be a positive safe integer");
        }
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        byte[] chunk = new byte[65536];
        for (long offset = 0; offset < length;) {
            monitor.checkCancelled();
            Address at;
            try { at = start.addNoWrap(offset); }
            catch (Exception endOfSpace) { break; }
            MemoryBlock block = currentProgram.getMemory().getBlock(at);
            if (block == null || !block.isInitialized()) break;
            int count = (int) Math.min(chunk.length, Math.min(length - offset, block.getEnd().subtract(at) + 1));
            int read = currentProgram.getMemory().getBytes(at, chunk, 0, count);
            bytes.write(chunk, 0, read);
            if (read != count) break;
            offset += read;
        }
        JsonObject result = new JsonObject();
        result.addProperty("address", canonicalAddress(start));
        result.addProperty("requested_bytes", length);
        result.addProperty("returned_bytes", bytes.size());
        result.addProperty("bytes_hex", bytesHex(bytes.toByteArray()));
        result.addProperty("complete", bytes.size() == length);
        return result;
    }

    private record ByteSearchBlock(MemoryBlock block, Address low, Address high) {}

    private JsonObject searchMemoryBytes(JsonObject params, SessionDescriptor descriptor) throws Exception {
        // The TypeScript byte-pattern owner compiles public whitespace/wildcards
        // into canonical bytes and masks. This socket boundary accepts only those bytes.
        Set<String> keys = params.keySet();
        if (!keys.containsAll(Set.of("document", "pattern", "mask", "limit")) ||
            !Set.of("document", "pattern", "mask", "start", "end", "limit", "cursor").containsAll(keys))
            throw new RequestFailure("invalid_request", "Bridge request fields are invalid");
        requireDocument(params);
        String pattern = requireString(params, "pattern"), mask = requireString(params, "mask");
        if (pattern.isEmpty() || pattern.length() % 2 != 0 || mask.length() != pattern.length() ||
            !isHexadecimal(pattern, 0, pattern.length()) || !isHexadecimal(mask, 0, mask.length()))
            throw new RequestFailure("invalid_request", "Use equal-length canonical hexadecimal pattern and mask bytes");
        byte[] bytes = new byte[pattern.length() / 2], masks = new byte[bytes.length];
        boolean constrained = false;
        for (int i = 0; i < bytes.length; i++) {
            monitor.checkCancelled();
            masks[i] = (byte) Integer.parseInt(mask.substring(i * 2, i * 2 + 2), 16);
            bytes[i] = (byte) (Integer.parseInt(pattern.substring(i * 2, i * 2 + 2), 16) & masks[i]);
            constrained |= masks[i] != 0;
        }
        if (!constrained) throw new RequestFailure("invalid_request", "Pattern must constrain at least one bit");
        int limit = requireBoundedInteger(params, "limit", 1, Integer.MAX_VALUE);
        Address start = params.has("start") ? requireAddress(params, "start") : null;
        Address end = params.has("end") ? requireAddress(params, "end") : null;
        if (start != null && end != null &&
            (!start.getAddressSpace().equals(end.getAddressSpace()) || start.compareTo(end) > 0))
            throw new RequestFailure("invalid_request", "Search bounds must be ordered in one address space");
        JsonArray identity = new JsonArray();
        for (String value : new String[] { descriptor.targetSha256, descriptor.profileDigest,
                bytesHex(bytes), bytesHex(masks), start == null ? "" : canonicalAddress(start),
                end == null ? "" : canonicalAddress(end), optionalString(params, "document"), Long.toString(currentProgram.getModificationNumber() - byteSearchInitialModification) }) identity.add(value);
        String binding = bytesHex(MessageDigest.getInstance("SHA-256").digest(identity.toString().getBytes(StandardCharsets.UTF_8)));
        String cursor = params.has("cursor") ? requireString(params, "cursor") : null;
        Address resume = null;
        if (cursor != null) {
            // The prefix is a one-way digest of target, profile, pattern,
            // mask, bounds, and document. A mismatch cannot name which one
            // differs, so this code reports the binding instead of schema repair.
            if (!cursor.startsWith(binding + ":"))
                throw new RequestFailure("byte_search_cursor_mismatch",
                    "Byte search cursor does not match this search. It is bound to the target, analysis profile (including a selected Ghidra project), pattern, mask, bounds, document and analyzed Program generation, and does not identify which of those differs.");
            resume = parseReaAddress(cursor.substring(binding.length() + 1));
            MemoryBlock resumedBlock = currentProgram.getMemory().getBlock(resume);
            Address bound = start == null ? end : start;
            if (resumedBlock == null || !resumedBlock.isInitialized() ||
                (bound == null && (!resumedBlock.isLoaded() || resumedBlock.isOverlay())) ||
                (bound != null && !bound.getAddressSpace().equals(resume.getAddressSpace())) ||
                (start != null && resume.compareTo(start) < 0) ||
                (end != null && resume.compareTo(end) > 0))
                throw new RequestFailure("invalid_request", "Byte search cursor lies outside initialized query memory");
        }
        List<MemoryBlock> ordered = new ArrayList<>(List.of(currentProgram.getMemory().getBlocks()));
        ordered.sort(Comparator.comparing(MemoryBlock::getStart));
        JsonArray matches = new JsonArray();
        JsonArray blocks = new JsonArray();
        JsonArray skipped = new JsonArray();
        JsonArray notLoaded = new JsonArray();
        JsonArray overlays = new JsonArray();
        List<ByteSearchBlock> eligible = new ArrayList<>();
        for (MemoryBlock block : ordered) {
            monitor.checkCancelled();
            Address low = block.getStart();
            Address high = block.getEnd();
            Address bound = start == null ? end : start;
            if (bound != null && !bound.getAddressSpace().equals(low.getAddressSpace())) continue;
            // Without bounds, search loaded non-overlay memory. Unloaded file
            // parts and loaded overlays stay reachable through explicit bounds.
            if (bound == null && !block.isLoaded()) {
                notLoaded.add(byteSearchCoverage(block, low, high));
                continue;
            }
            if (bound == null && block.isOverlay()) {
                overlays.add(byteSearchCoverage(block, low, high));
                continue;
            }
            if (start != null && low.compareTo(start) < 0) low = start;
            if (end != null && high.compareTo(end) > 0) high = end;
            if (low.compareTo(high) > 0) continue;
            if (!block.isInitialized()) {
                skipped.add(byteSearchCoverage(block, low, high));
                continue;
            }
            if (low.getAddressSpace().getAddressableUnitSize() != 1)
                throw new RequestFailure("method_unavailable", "Byte search requires byte-addressed memory; selected space " + low.getAddressSpace().getName() + " has a larger addressable unit");
            eligible.add(new ByteSearchBlock(block, low, high));
        }
        long covered = 0;
        String next = null;
        for (int first = 0; first < eligible.size() && next == null;) {
            monitor.checkCancelled();
            int last = first;
            while (last + 1 < eligible.size()) {
                monitor.checkCancelled();
                ByteSearchBlock previous = eligible.get(last);
                ByteSearchBlock following = eligible.get(last + 1);
                if (!previous.high().getAddressSpace().equals(following.low().getAddressSpace()) ||
                    previous.high().next() == null || !previous.high().next().equals(following.low())) break;
                last++;
            }
            Address low = eligible.get(first).low();
            Address high = eligible.get(last).high();
            if (resume != null && low.compareTo(resume) < 0) low = resume;
            if (low.compareTo(high) <= 0 && low.getAddressSpace().equals(high.getAddressSpace())) {
                Address at = low;
                Address examinedEnd = high;
                while (at != null && at.compareTo(high) <= 0 && high.subtract(at) >= bytes.length - 1L) {
                    monitor.checkCancelled();
                    // findBytes bounds candidate starts. The entire candidate remains in this eligible run.
                    Address found = currentProgram.getMemory().findBytes(at, high.subtract(bytes.length - 1L), bytes, masks, true, monitor);
                    monitor.checkCancelled();
                    if (found == null || high.subtract(found) < bytes.length - 1L) break;
                    if (matches.size() == limit) {
                        next = binding + ":" + canonicalAddress(found);
                        examinedEnd = found.addNoWrap(bytes.length - 1L);
                        break;
                    }
                    MemoryBlock matchBlock = currentProgram.getMemory().getBlock(found);
                    JsonObject match = new JsonObject();
                    match.addProperty("address", canonicalAddress(found));
                    match.addProperty("segment", matchBlock.getName());
                    Long offset = targetFileOffset(matchBlock, found).offset();
                    match.add("file_offset", offset == null ? JsonNull.INSTANCE : GSON.toJsonTree(offset));
                    Function function = currentProgram.getFunctionManager().getFunctionContaining(found);
                    JsonObject procedure = new JsonObject();
                    if (function != null) {
                        procedure.addProperty("address", canonicalAddress(function.getEntryPoint()));
                        procedure.addProperty("name", function.getName(true));
                    }
                    match.add("procedure", function == null ? JsonNull.INSTANCE : procedure);
                    matches.add(match);
                    at = found.next();
                }
                for (int index = first; index <= last; index++) {
                    monitor.checkCancelled();
                    ByteSearchBlock item = eligible.get(index);
                    Address coveredLow = item.low().compareTo(low) < 0 ? low : item.low();
                    Address coveredHigh = item.high().compareTo(examinedEnd) > 0 ? examinedEnd : item.high();
                    if (coveredLow.compareTo(coveredHigh) > 0) continue;
                    JsonObject coverage = byteSearchCoverage(item.block(), coveredLow, coveredHigh);
                    covered = Math.addExact(covered, coverage.get("bytes").getAsLong());
                    blocks.add(coverage);
                }
            }
            first = last + 1;
        }
        JsonObject searched = new JsonObject();
        searched.add("blocks", blocks);
        searched.addProperty("bytes", covered);
        searched.add("skipped_uninitialized", skipped);
        searched.add("skipped_not_loaded", notLoaded);
        searched.add("skipped_overlays", overlays);
        JsonObject result = new JsonObject();
        result.add("matches", matches);
        result.add("searched", searched);
        result.addProperty("complete", next == null);
        result.add("next_cursor", next == null ? JsonNull.INSTANCE : GSON.toJsonTree(next));
        return result;
    }

    private static JsonObject byteSearchCoverage(MemoryBlock block, Address low, Address high) {
        JsonObject result = new JsonObject();
        result.addProperty("segment", block.getName());
        result.addProperty("start", canonicalAddress(low));
        result.addProperty("end", canonicalAddress(high));
        result.addProperty("bytes", high.subtract(low) + 1);
        return result;
    }

    private static final BigInteger SIGNED_64_MINIMUM = BigInteger.ONE.shiftLeft(63).negate();
    private static final BigInteger UNSIGNED_64_MAXIMUM = BigInteger.ONE.shiftLeft(64).subtract(BigInteger.ONE);

    /** Parse a decimal or 0x hexadecimal integer, optionally negated, within 64 bits. */
    private static BigInteger requireInstructionScalar(String text, String name) {
        boolean negative = text.startsWith("-");
        String digits = negative ? text.substring(1) : text;
        BigInteger value;
        try {
            value = digits.regionMatches(true, 0, "0x", 0, 2)
                ? (isHexadecimal(digits, 2, digits.length()) ? new BigInteger(digits.substring(2), 16) : null)
                : (!digits.isEmpty() && digits.chars().allMatch(Character::isDigit) && digits.chars().allMatch(c -> c < 128)
                    ? new BigInteger(digits) : null);
            if (value == null) throw new NumberFormatException();
        } catch (NumberFormatException failure) {
            throw new RequestFailure("invalid_request", name + " must be a decimal or 0x hexadecimal integer within 64 bits");
        }
        if (negative) value = value.negate();
        if (value.compareTo(SIGNED_64_MINIMUM) < 0 || value.compareTo(UNSIGNED_64_MAXIMUM) > 0)
            throw new RequestFailure("invalid_request", name + " must be a decimal or 0x hexadecimal integer within 64 bits");
        return value;
    }

    /** Parse a nonzero 0x hexadecimal mask within unsigned 64 bits. */
    private static BigInteger requireInstructionMask(String text) {
        BigInteger value = null;
        if (text.regionMatches(true, 0, "0x", 0, 2) && isHexadecimal(text, 2, text.length())) {
            try {
                value = new BigInteger(text.substring(2), 16);
            } catch (NumberFormatException failure) {
                value = null;
            }
        }
        if (value == null || value.signum() == 0 || value.compareTo(UNSIGNED_64_MAXIMUM) > 0)
            throw new RequestFailure("invalid_request",
                "scalar_mask must be a nonzero 0x hexadecimal mask within 64 bits");
        return value;
    }

    private static ValueMatcher instructionTextMatcher(
        String text,
        boolean regex,
        boolean caseSensitive,
        boolean whole
    ) {
        if (regex) return regexMatcher(text, caseSensitive);
        if (whole) return value -> caseSensitive ? value.equals(text) : value.equalsIgnoreCase(text);
        return value -> {
            if (caseSensitive) return value.contains(text);
            for (int index = 0; index + text.length() <= value.length(); index++)
                if (value.regionMatches(true, index, text, 0, text.length())) return true;
            return false;
        };
    }

    private static boolean instructionScalarMatches(
        BigInteger query,
        BigInteger mask,
        long signedValue,
        long unsignedValue
    ) {
        if (mask == null) {
            return BigInteger.valueOf(signedValue).equals(query) ||
                new BigInteger(Long.toUnsignedString(unsignedValue)).equals(query);
        }
        long maskBits = mask.longValue();
        long maskedQuery = query.longValue() & maskBits;
        return (signedValue & maskBits) == maskedQuery ||
            (unsignedValue & maskBits) == maskedQuery;
    }

    private JsonObject searchInstructions(JsonObject params, SessionDescriptor descriptor) throws Exception {
        // Optional query and scope fields are omitted when absent; JSON encoding drops those keys.
        Set<String> keys = params.keySet();
        if (!keys.containsAll(Set.of("document", "mode", "case_sensitive", "limit", "max_instructions")) ||
            !Set.of("document", "mnemonic", "operand", "mode", "case_sensitive", "scalar", "scalar_mask",
                "procedure", "start", "end", "limit", "cursor", "max_instructions").containsAll(keys))
            throw new RequestFailure("invalid_request", "Bridge request fields are invalid");
        requireDocument(params);
        String mode = requireString(params, "mode");
        if (!mode.equals("literal") && !mode.equals("regex"))
            throw new RequestFailure("invalid_request", "mode must be literal or regex");
        boolean regex = mode.equals("regex");
        boolean caseSensitive = requireBoolean(params, "case_sensitive");
        String mnemonicText = params.has("mnemonic") ? requireString(params, "mnemonic") : null;
        String operandText = params.has("operand") ? requireString(params, "operand") : null;
        BigInteger scalarValue = params.has("scalar")
            ? requireInstructionScalar(requireString(params, "scalar"), "scalar") : null;
        BigInteger maskValue = params.has("scalar_mask")
            ? requireInstructionMask(requireString(params, "scalar_mask")) : null;
        if (mnemonicText == null && operandText == null && scalarValue == null)
            throw new RequestFailure("invalid_request", "Supply at least one of mnemonic, operand, or scalar");
        if (maskValue != null && scalarValue == null)
            throw new RequestFailure("invalid_request", "scalar_mask requires scalar");
        if (params.has("procedure") && (params.has("start") || params.has("end")))
            throw new RequestFailure("invalid_request", "Select either procedure or start/end bounds, not both");
        int limit = requireBoundedInteger(params, "limit", 1, Integer.MAX_VALUE);
        int maxInstructions = requireBoundedInteger(params, "max_instructions", 1, Integer.MAX_VALUE);
        ValueMatcher mnemonicMatcher = mnemonicText == null ? null
            : instructionTextMatcher(mnemonicText, regex, caseSensitive, true);
        ValueMatcher operandMatcher = operandText == null ? null
            : instructionTextMatcher(operandText, regex, caseSensitive, false);

        // Scope: one function body, inclusive bounds, or loaded initialized non-overlay memory.
        String scope;
        AddressSet selected = new AddressSet();
        JsonArray skipped = new JsonArray();
        String procedureIdentity = "";
        if (params.has("procedure")) {
            scope = "procedure";
            Function function = resolveProcedure(requireString(params, "procedure"));
            procedureIdentity = canonicalAddress(function.getEntryPoint());
            selected.add(function.getBody());
        } else if (params.has("start") || params.has("end")) {
            scope = "range";
            Address start = params.has("start") ? requireAddress(params, "start") : null;
            Address end = params.has("end") ? requireAddress(params, "end") : null;
            if (start == null) start = end.getAddressSpace().getMinAddress();
            if (end == null) end = start.getAddressSpace().getMaxAddress();
            if (!start.getAddressSpace().equals(end.getAddressSpace()) || start.compareTo(end) > 0)
                throw new RequestFailure("invalid_request", "Search bounds must be ordered in one address space");
            selected.addRange(start, end);
        } else {
            scope = "program";
            List<MemoryBlock> ordered = new ArrayList<>(List.of(currentProgram.getMemory().getBlocks()));
            ordered.sort(Comparator.comparing(MemoryBlock::getStart));
            for (MemoryBlock block : ordered) {
                monitor.checkCancelled();
                String reason = !block.isLoaded() ? "not_loaded" : block.isOverlay() ? "overlay"
                    : !block.isInitialized() ? "uninitialized" : null;
                if (reason == null) {
                    selected.addRange(block.getStart(), block.getEnd());
                    continue;
                }
                JsonObject row = new JsonObject();
                row.addProperty("segment", block.getName());
                row.addProperty("reason", reason);
                skipped.add(row);
            }
        }
        JsonArray identity = new JsonArray();
        for (String value : new String[] { descriptor.targetSha256, descriptor.profileDigest, mode,
                Boolean.toString(caseSensitive), mnemonicText == null ? "" : mnemonicText,
                operandText == null ? "" : operandText, scalarValue == null ? "" : scalarValue.toString(),
                maskValue == null ? "" : maskValue.toString(), scope, procedureIdentity,
                params.has("start") ? canonicalAddress(requireAddress(params, "start")) : "",
                params.has("end") ? canonicalAddress(requireAddress(params, "end")) : "",
                String.valueOf(optionalString(params, "document")),
                Long.toString(currentProgram.getModificationNumber() - byteSearchInitialModification) }) identity.add(value);
        String binding = bytesHex(MessageDigest.getInstance("SHA-256").digest(identity.toString().getBytes(StandardCharsets.UTF_8)));
        AddressSetView remaining = selected;
        if (params.has("cursor")) {
            String cursor = requireString(params, "cursor");
            // The prefix is a one-way digest of target, profile, query, scope
            // and document. A mismatch cannot name which one differs.
            if (!cursor.startsWith(binding + ":"))
                throw new RequestFailure("instruction_search_cursor_mismatch",
                    "Instruction search cursor does not match this search. It is bound to the target, analysis profile (including a selected Ghidra project), query, scope, document and analyzed Program generation, and does not identify which of those differs.");
            Address resume = parseReaAddress(cursor.substring(binding.length() + 1));
            if (!selected.contains(resume))
                throw new RequestFailure("invalid_request", "Instruction search cursor lies outside the selected scope");
            AddressSet after = new AddressSet();
            for (AddressRange range : selected.getAddressRanges()) {
                monitor.checkCancelled();
                if (range.getMaxAddress().compareTo(resume) < 0) continue;
                Address low = range.getMinAddress().compareTo(resume) < 0 ? resume : range.getMinAddress();
                after.addRange(low, range.getMaxAddress());
            }
            remaining = after;
        }

        JsonArray matches = new JsonArray();
        String next = null;
        boolean truncated = false;
        int examined = 0;
        Address first = null;
        Address last = null;
        FunctionManager functions = currentProgram.getFunctionManager();
        InstructionIterator instructions = currentProgram.getListing().getInstructions(remaining, true);
        while (instructions.hasNext()) {
            monitor.checkCancelled();
            Instruction instruction = instructions.next();
            Address at = instruction.getMinAddress();
            // Stop before evaluating another instruction: examined counts all query work.
            if (examined == maxInstructions || matches.size() == limit) {
                next = binding + ":" + canonicalAddress(at);
                truncated = examined == maxInstructions;
                break;
            }
            if (mnemonicMatcher != null && !mnemonicMatcher.matches(instruction.getMnemonicString())) {
                examined++;
                if (first == null) first = at;
                last = at;
                continue;
            }
            int operandCount = instruction.getNumOperands();
            int textOperand = -1;
            if (operandMatcher != null) {
                for (int index = 0; index < operandCount && textOperand < 0; index++)
                    if (operandMatcher.matches(instruction.getDefaultOperandRepresentation(index))) textOperand = index;
            }
            int scalarOperand = -1;
            Scalar matchedScalar = null;
            if (scalarValue != null && (operandMatcher == null || textOperand >= 0)) {
                for (int index = 0; index < operandCount && matchedScalar == null; index++) {
                    for (Object object : instruction.getOpObjects(index)) {
                        if (!(object instanceof Scalar scalar)) continue;
                        if (instructionScalarMatches(
                                scalarValue, maskValue, scalar.getSignedValue(), scalar.getUnsignedValue())) {
                            matchedScalar = scalar;
                            scalarOperand = index;
                            break;
                        }
                    }
                }
            }
            boolean matched = (operandMatcher == null || textOperand >= 0) &&
                (scalarValue == null || matchedScalar != null);
            examined++;
            if (first == null) first = at;
            last = at;
            if (!matched) continue;
            JsonObject match = new JsonObject();
            match.addProperty("address", canonicalAddress(at));
            Function function = functions.getFunctionContaining(at);
            if (function == null) match.add("procedure", JsonNull.INSTANCE);
            else {
                JsonObject procedure = new JsonObject();
                procedure.addProperty("address", canonicalAddress(function.getEntryPoint()));
                procedure.addProperty("name", function.getName(true));
                match.add("procedure", procedure);
            }
            match.addProperty("mnemonic", instruction.getMnemonicString());
            JsonArray operands = new JsonArray();
            for (int index = 0; index < operandCount; index++)
                operands.add(instruction.getDefaultOperandRepresentation(index));
            match.add("operands", operands);
            match.addProperty("bytes", bytesHex(instruction.getBytes()));
            int matchedOperand = scalarOperand >= 0 ? scalarOperand : textOperand;
            match.add("matched_operand", matchedOperand < 0 ? JsonNull.INSTANCE : GSON.toJsonTree(matchedOperand));
            match.add("matched_text_operand", textOperand < 0 ? JsonNull.INSTANCE : GSON.toJsonTree(textOperand));
            if (matchedScalar == null) match.add("matched_scalar", JsonNull.INSTANCE);
            else {
                JsonObject value = new JsonObject();
                value.addProperty("unsigned", "0x" + Long.toHexString(matchedScalar.getUnsignedValue()));
                value.addProperty("signed", Long.toString(matchedScalar.getSignedValue()));
                value.addProperty("bit_width", matchedScalar.bitLength());
                match.add("matched_scalar", value);
            }
            matches.add(match);
        }
        JsonArray ranges = new JsonArray();
        for (AddressRange range : selected.getAddressRanges()) {
            monitor.checkCancelled();
            JsonObject row = new JsonObject();
            row.addProperty("start", canonicalAddress(range.getMinAddress()));
            row.addProperty("end", canonicalAddress(range.getMaxAddress()));
            ranges.add(row);
        }
        JsonObject searched = new JsonObject();
        searched.addProperty("scope", scope);
        searched.add("ranges", ranges);
        searched.add("skipped", skipped);
        searched.addProperty("instructions", examined);
        searched.add("first", first == null ? JsonNull.INSTANCE : GSON.toJsonTree(canonicalAddress(first)));
        searched.add("last", last == null ? JsonNull.INSTANCE : GSON.toJsonTree(canonicalAddress(last)));
        JsonObject budget = new JsonObject();
        budget.addProperty("parameter", "max_instructions");
        budget.addProperty("max_instructions", maxInstructions);
        JsonObject result = new JsonObject();
        result.add("matches", matches);
        result.add("searched", searched);
        result.add("budget", budget);
        result.addProperty("truncated", truncated);
        result.addProperty("complete", next == null);
        result.add("next_cursor", next == null ? JsonNull.INSTANCE : GSON.toJsonTree(next));
        return result;
    }

    private record TargetFileOffset(Long offset, int mappings) {}

    private TargetFileOffset targetFileOffset(MemoryBlock block, Address address) throws Exception {
        Long offset = null;
        int mappings = 0;
        for (MemoryBlockSourceInfo source : block.getSourceInfos()) {
            if (!source.contains(address) || source.getFileBytes().isEmpty() ||
                !isTargetSource(source.getFileBytes().get())) continue;
            long candidate = source.getFileBytesOffset(address);
            if (candidate < 0) continue;
            offset = candidate;
            mappings++;
        }
        return new TargetFileOffset(mappings == 1 && offset <= 9007199254740991L ? offset : null, mappings);
    }


    private boolean isTargetSource(FileBytes source) throws Exception {
        Boolean observed = targetSourceIdentity.get(source);
        if (observed != null) return observed;
        // Original FileBytes are immutable even when analysis memory is edited.
        // Partial/auxiliary sources remain inspectable but cannot establish an
        // original-target offset from their object-local coordinates alone.
        boolean matched = source.getFileOffset() == 0 &&
            constantTimeEquals(hashFileBytes(source, false), admittedTargetSha256);
        targetSourceIdentity.put(source, matched);
        return matched;
    }

    private JsonObject addressToFileOffset(JsonObject params) throws Exception {
        requireKeys(params, Set.of("document", "address"));
        requireDocument(params);
        Address address = requireAddress(params, "address");
        MemoryBlock block = currentProgram.getMemory().getBlock(address);
        if (block == null || !block.isInitialized())
            throw new RequestFailure("invalid_request", "Address has no initialized file-backed memory: " + canonicalAddress(address));
        TargetFileOffset source = targetFileOffset(block, address);
        if (source.offset() == null)
            throw new RequestFailure("invalid_request", "Address has " + source.mappings() + " authoritative original-target source mappings with a safe file offset: " + canonicalAddress(address));
        JsonObject result = new JsonObject();
        result.addProperty("address", canonicalAddress(address));
        result.addProperty("file_offset", source.offset());
        return result;
    }

    private void initializeDecompiler() throws Exception {
        if (runtimeCalls == null) {
            runtimeCalls = new ReaGhidraRuntimeCalls(currentProgram, monitor);
            runtimeCalls.initialize();
        }
        if (swiftErrorCalls == null) {
            swiftErrorCalls = new ReaGhidraSwiftErrorCalls(currentProgram, monitor);
            swiftErrorCalls.initialize();
        }
        DecompileOptions options = new DecompileOptions();
        options.setMaxInstructions(Integer.MAX_VALUE);
        decompiler = new DecompInterface();
        decompiler.setOptions(options);
        decompiler.toggleCCode(true);
        decompiler.toggleSyntaxTree(true);
        decompiler.toggleJumpLoads(true);
        if (!decompiler.openProgram(currentProgram)) {
            throw new IllegalStateException("Ghidra decompiler could not open the imported Program");
        }
    }

    private JsonElement procedurePseudocode(JsonObject params) throws Exception {
        requireKeys(params, Set.of("document", "procedure"));
        requireDocument(params);
        Function function = resolveProcedure(requireString(params, "procedure"));
        String value = decompiledText(decompile(function));
        List<String> limitations = new ArrayList<>(noReturnCallLimitations(
            currentProgram.getListing().getInstructions(function.getBody(), true)
        ));
        limitations.addAll(swiftErrorCalls.limitations(function));
        limitations.addAll(runtimeCalls.limitations(function));
        return functionObservation(
            value == null ? JsonNull.INSTANCE : GSON.toJsonTree(value),
            limitations
        );
    }

    private JsonElement procedureAssembly(JsonObject params) throws Exception {
        requireKeys(params, Set.of("document", "procedure"));
        requireDocument(params);
        Function function = resolveProcedure(requireString(params, "procedure"));
        InstructionScan scan = scanInstructions(function, Integer.MAX_VALUE);
        return functionObservation(
            GSON.toJsonTree(renderAssembly(scan.instructions)),
            noReturnCallLimitations(scan.instructions)
        );
    }

    private JsonObject readFunctionInstructions(JsonObject params) throws Exception {
        requireKeys(params, Set.of("document", "procedure"));
        requireDocument(params);
        Function function = resolveProcedure(requireString(params, "procedure"));
        InstructionScan scan = scanInstructions(function, Integer.MAX_VALUE);
        JsonArray items = new JsonArray();
        for (String line : renderAssemblyLines(scan.instructions)) {
            items.add(line);
        }

        JsonArray limitations = new JsonArray();
        limitations.add("Instruction text and ordering are Ghidra-specific representations.");
        limitations.add(
            "The fast path does not invoke the decompiler or scan whole-program names and strings."
        );
        List<String> boundaryLimitations = noReturnCallLimitations(scan.instructions);
        for (String limitation : boundaryLimitations) limitations.add(limitation);
        JsonObject result = new JsonObject();
        result.add("procedure", procedureIdentity(function));
        result.add("instructions", items);
        result.add("limitations", limitations);
        return functionObservation(result, boundaryLimitations);
    }

    private JsonArray procedureCalls(JsonObject params, boolean callers) throws Exception {
        requireKeys(params, Set.of("document", "procedure"));
        requireDocument(params);
        Function function = resolveProcedure(requireString(params, "procedure"));
        Set<Function> observed = callers
            ? function.getCallingFunctions(monitor)
            : function.getCalledFunctions(monitor);
        List<Function> ordered = new ArrayList<>(observed);
        ordered.sort(Comparator.comparing(Function::getEntryPoint));
        JsonArray result = new JsonArray();
        for (Function item : ordered) {
            result.add(canonicalAddress(item.getEntryPoint()));
        }
        return result;
    }

    private JsonObject procedureInfo(JsonObject params) throws Exception {
        requireKeys(params, Set.of("document", "procedure"));
        requireDocument(params);
        Function function = resolveProcedure(requireString(params, "procedure"));
        JsonObject result = new JsonObject();
        result.addProperty("name", procedureName(function));
        result.addProperty("entrypoint", canonicalAddress(function.getEntryPoint()));
        result.addProperty("basicblock_count", basicBlocks(function).size());
        JsonObject body = functionBody(function);
        result.addProperty("length", body.get("total_bytes").getAsLong());
        result.add("body", body);
        result.addProperty("signature", function.getPrototypeString(false, true));
        result.add("locals", functionLocals(function));
        result.add("classification", functionClassification(function));
        return functionObservation(
            result,
            noReturnCallLimitations(
                currentProgram.getListing().getInstructions(function.getBody(), true)
            )
        );
    }

    private JsonObject procedureReferences(JsonObject params) throws Exception {
        requireKeys(
            params,
            Set.of(
                "document",
                "procedure",
                "direction"
            )
        );
        requireDocument(params);
        Function function = resolveProcedure(requireString(params, "procedure"));
        String direction = requireString(params, "direction");
        if (!direction.equals("incoming") && !direction.equals("outgoing")) {
            throw new RequestFailure("invalid_request", "direction must be incoming or outgoing");
        }
        List<Reference> references = collectReferences(function, direction);
        JsonArray edges = new JsonArray();
        for (Reference reference : references) {
            edges.add(referenceEdge(reference));
        }
        JsonObject result = new JsonObject();
        result.add("procedure", procedureIdentity(function));
        result.addProperty("direction", direction);
        result.add("references", edges);
        result.addProperty("reference_kinds_available", true);
        JsonArray unresolvedCalls = new JsonArray();
        if (direction.equals("outgoing")) for (Instruction instruction : scanInstructions(function, Integer.MAX_VALUE).instructions) {
            if (!instruction.getFlowType().isCall()) continue;
            boolean resolved = false;
            for (Reference reference : instruction.getReferencesFrom()) if (reference.getReferenceType().isCall()) resolved = true;
            if (!resolved) {
                JsonObject site = new JsonObject();
                site.addProperty("address", canonicalAddress(instruction.getAddress()));
                site.addProperty("reason", "Instruction decoder identifies a call but ReferenceManager supplies no call destination");
                unresolvedCalls.add(site);
            }
        }
        result.add("unresolved_calls", unresolvedCalls);
        return result;
    }

    private JsonObject inspectNativeDataType(JsonObject params) throws Exception {
        requireKeys(params, Set.of("document", "type", "address"));
        requireDocument(params);
        boolean byType = params.has("type") && !params.get("type").isJsonNull();
        boolean byAddress = params.has("address") && !params.get("address").isJsonNull();
        if (byType == byAddress) throw new RequestFailure("invalid_request", "Supply exactly one of type or address");
        DataType type;
        Address address = null;
        if (byType) type = currentProgram.getDataTypeManager().getDataType(requireString(params, "type"));
        else {
            address = requireAddress(params, "address");
            Data data = currentProgram.getListing().getDefinedDataAt(address);
            type = data == null ? null : data.getDataType();
        }
        JsonObject result = new JsonObject();
        result.addProperty("status", type == null ? "unavailable" : "available");
        result.add("reason", type == null ? GSON.toJsonTree("No exact database type or defined typed data exists at the selected identity") : JsonNull.INSTANCE);
        for (String key : List.of("id", "name", "source_archive", "size_bytes", "alignment_bytes", "packing_enabled", "referenced_type", "array_count", "array_stride_bytes")) result.add(key, JsonNull.INSTANCE);
        result.add("address", address == null ? JsonNull.INSTANCE : GSON.toJsonTree(canonicalAddress(address)));
        result.addProperty("source", "analysis-database");
        result.addProperty("kind", "unavailable");
        JsonArray fields = new JsonArray();
        JsonArray members = new JsonArray();
        int totalFields = 0;
        if (type != null) {
            result.addProperty("id", type.getPathName());
            result.addProperty("name", type.getName());
            if (type.getSourceArchive() != null) result.addProperty("source_archive", type.getSourceArchive().getName());
            if (type.getLength() >= 0) result.addProperty("size_bytes", type.getLength());
            if (type.getAlignment() > 0) result.addProperty("alignment_bytes", type.getAlignment());
            result.addProperty("kind", dataTypeKind(type));
            if (isCallerDefinedType(type)) result.addProperty("source", "caller-defined");
            if (type instanceof ghidra.program.model.data.Composite composite) {
                result.addProperty("packing_enabled", composite.isPackingEnabled());
                ghidra.program.model.data.DataTypeComponent[] components = composite.getComponents();
                totalFields = components.length;
                for (int index = 0; index < Math.min(components.length, 20_000); index++) {
                    monitor.checkCancelled();
                    ghidra.program.model.data.DataTypeComponent component = components[index];
                    JsonObject field = new JsonObject();
                    field.addProperty("ordinal", component.getOrdinal());
                    field.add("name", component.getFieldName() == null ? JsonNull.INSTANCE : GSON.toJsonTree(component.getFieldName()));
                    field.addProperty("offset_bytes", component.getOffset());
                    field.add("size_bytes", component.getLength() < 0 ? JsonNull.INSTANCE : GSON.toJsonTree(component.getLength()));
                    field.addProperty("type_id", component.getDataType().getPathName());
                    field.add("bit_size", JsonNull.INSTANCE);
                    field.add("bit_offset", JsonNull.INSTANCE);
                    if (component.getDataType() instanceof ghidra.program.model.data.BitFieldDataType bitfield) {
                        field.addProperty("bit_size", bitfield.getBitSize());
                        field.addProperty("bit_offset", bitfield.getBitOffset());
                        JsonObject bitField = new JsonObject();
                        bitField.addProperty("base_type_id", bitfield.getBaseDataType().getPathName());
                        bitField.addProperty("declared_bit_size", bitfield.getDeclaredBitSize());
                        bitField.addProperty("component_type_lookup", typeLookupResult(bitfield));
                        bitField.addProperty("base_type_lookup", typeLookupResult(bitfield.getBaseDataType()));
                        field.add("bit_field", bitField);
                    }
                    field.addProperty("status", "observed");
                    field.addProperty("flexible_tail", "unknown");
                    fields.add(field);
                }
            } else if (type instanceof ghidra.program.model.data.Enum enumeration) {
                String[] names = enumeration.getNames();
                totalFields = names.length;
                java.util.Arrays.sort(names);
                for (int index = 0; index < Math.min(names.length, 20_000); index++) {
                    monitor.checkCancelled();
                    JsonObject member = new JsonObject();
                    member.addProperty("name", names[index]);
                    member.addProperty("value", Long.toString(enumeration.getValue(names[index])));
                    members.add(member);
                }
            } else if (type instanceof ghidra.program.model.data.Pointer pointer) {
                if (pointer.getDataType() != null) result.addProperty("referenced_type", pointer.getDataType().getPathName());
            } else if (type instanceof ghidra.program.model.data.Array array) {
                result.addProperty("referenced_type", array.getDataType().getPathName());
                result.addProperty("array_count", array.getNumElements());
                result.addProperty("array_stride_bytes", array.getElementLength());
            } else if (type instanceof ghidra.program.model.data.TypeDef alias) {
                result.addProperty("referenced_type", alias.getDataType().getPathName());
            } else if (type instanceof ghidra.program.model.data.FunctionDefinition function) {
                JsonObject prototype = new JsonObject();
                prototype.addProperty("return_type", function.getReturnType().getPathName());
                JsonArray parameters = new JsonArray();
                // An existing project type can hold any number of parameters; bound them like fields.
                ghidra.program.model.data.ParameterDefinition[] arguments = function.getArguments();
                for (int index = 0; index < Math.min(arguments.length, 20_000); index++) {
                    monitor.checkCancelled();
                    ghidra.program.model.data.ParameterDefinition parameter = arguments[index];
                    JsonObject item = new JsonObject();
                    String name = parameter.getName();
                    item.add("name", name == null || name.isEmpty() ? JsonNull.INSTANCE : GSON.toJsonTree(name));
                    item.addProperty("type", parameter.getDataType().getPathName());
                    parameters.add(item);
                }
                prototype.add("parameters", parameters);
                prototype.addProperty("total_parameters", arguments.length);
                prototype.addProperty("parameters_truncated", arguments.length > 20_000);
                prototype.addProperty("varargs", function.hasVarArgs());
                prototype.addProperty("calling_convention", function.getCallingConventionName());
                result.add("function_definition", prototype);
            }
        }
        result.add("fields", fields);
        result.add("members", members);
        result.addProperty("total_fields", totalFields);
        result.addProperty("truncated", totalFields > 20_000);
        result.add("limitations", GSON.toJsonTree(List.of("Layouts are Ghidra data-type database observations; original debug/source authority and flexible-tail semantics are not inferred. Component type paths do not necessarily identify separately registered types; bit-field lookups report whether the manager resolves equivalent types.", "At most 20000 fields, enum members or function parameters are serialized per type to bound provider output. total_fields and truncated report omitted fields and members; function_definition.total_parameters and parameters_truncated report omitted parameters. Enum values preserve Ghidra's signed long representation.")));
        if (type != null) {
            JsonObject metadata = analysisExtensions.inspectDataType(currentProgram, type, address, monitor);
            if (metadata != null) result.add("metadata_recovery", metadata);
        }
        return result;
    }

    private static String dataTypeKind(DataType type) {
        return type instanceof ghidra.program.model.data.Structure ? "struct" : type instanceof ghidra.program.model.data.Union ? "union" : type instanceof ghidra.program.model.data.Enum ? "enum" : type instanceof ghidra.program.model.data.Pointer ? "pointer" : type instanceof ghidra.program.model.data.Array ? "array" : type instanceof ghidra.program.model.data.TypeDef ? "typedef" : type instanceof ghidra.program.model.data.FunctionDefinition ? "function" : type instanceof ghidra.program.model.data.BuiltInDataType ? "scalar" : "unsupported";
    }

    private String typeLookupResult(DataType type) {
        DataType resolved = currentProgram.getDataTypeManager().getDataType(type.getPathName());
        return resolved == null ? "not-found" : resolved.isEquivalent(type) ? "equivalent" : "different";
    }

    private JsonObject instructionReference(Reference reference) {
        JsonObject item = new JsonObject();
        JsonObject kind = referenceKind(reference);
        item.addProperty("source_address", canonicalAddress(reference.getFromAddress()));
        item.addProperty("target_address", canonicalAddress(reference.getToAddress()));
        for (String field : List.of("type", "call", "jump", "indirect", "computed",
                "operand_index", "data", "read", "write", "primary", "provenance"))
            item.add(field, kind.get(field));
        item.addProperty("source", normalizedSource(reference.getSource()));
        return item;
    }

    /** Decode one unlisted instruction into a detached object; never apply it. */
    private Instruction decodeUnlistedInstruction(Address address) throws Exception {
        ghidra.program.model.mem.MemoryBlock block = currentProgram.getMemory().getBlock(address);
        if (block == null || !block.isInitialized() || !block.isExecute() ||
            currentProgram.getListing().getInstructionContaining(address) != null ||
            currentProgram.getListing().getDefinedDataContaining(address) != null) return null;
        int alignment = currentProgram.getLanguage().getInstructionAlignment();
        if (alignment < 1 || Long.remainderUnsigned(address.getOffset(), alignment) != 0) return null;
        Instruction decoded;
        try { decoded = new PseudoDisassembler(currentProgram).disassemble(address); }
        catch (ghidra.program.model.lang.InsufficientBytesException |
               ghidra.program.model.lang.UnknownInstructionException |
               ghidra.program.model.lang.UnknownContextException unavailable) { return null; }
        if (decoded == null || !decoded.getAddress().equals(address) || decoded.getLength() < 1) return null;
        Address end;
        try { end = address.addNoWrap(decoded.getLength() - 1); }
        catch (ghidra.program.model.address.AddressOverflowException invalid) { return null; }
        if (!block.contains(end)) return null;
        AddressSet span = new AddressSet(address, end);
        if (currentProgram.getListing().getInstructions(span, true).hasNext() ||
            currentProgram.getListing().getDefinedData(span, true).hasNext()) return null;
        return decoded;
    }

    private JsonObject inspectNativeInstruction(JsonObject params, boolean includeIncoming) throws Exception {
        requireKeys(params, params.has("decode_unlisted") ? Set.of("document", "address", "decode_unlisted") : Set.of("document", "address"));
        requireDocument(params);
        boolean decodeUnlisted = false;
        if (params.has("decode_unlisted")) {
            JsonElement selected = params.get("decode_unlisted");
            if (!selected.isJsonPrimitive() || !selected.getAsJsonPrimitive().isBoolean())
                throw new RequestFailure("invalid_request", "decode_unlisted must be a boolean");
            decodeUnlisted = selected.getAsBoolean();
        }
        Address address = requireAddress(params, "address");
        Instruction instruction = currentProgram.getListing().getInstructionAt(address);
        boolean unlisted = false;
        if (instruction == null && decodeUnlisted) {
            instruction = decodeUnlistedInstruction(address);
            unlisted = instruction != null;
        }
        Function function = currentProgram.getFunctionManager().getFunctionContaining(address);
        JsonObject result = new JsonObject();
        result.addProperty("address", canonicalAddress(address));
        result.add("procedure", function == null ? JsonNull.INSTANCE : GSON.toJsonTree(canonicalAddress(function.getEntryPoint())));
        result.addProperty("architecture", currentProgram.getLanguageID().getIdAsString());
        result.addProperty("mode", currentProgram.getLanguage().getLanguageDescription().getVariant());
        result.add("decode_source", instruction == null ? JsonNull.INSTANCE : GSON.toJsonTree(unlisted ? "unlisted_program_bytes" : "listing"));
        result.addProperty("references_available", instruction != null && !unlisted);
        JsonArray operands = new JsonArray();
        JsonArray references = new JsonArray();
        JsonArray destinations = new JsonArray();
        JsonArray flowEvidence = new JsonArray();
        JsonObject flow = new JsonObject();
        flow.addProperty("kind", "unavailable");
        flow.addProperty("conditional", false);
        flow.addProperty("computed", false);
        if (instruction == null) {
            result.addProperty("status", !currentProgram.getMemory().contains(address) ? "outside-memory" : currentProgram.getListing().getInstructionContaining(address) != null
                ? "not-instruction-boundary" : currentProgram.getListing().getDefinedDataContaining(address) != null ? "data" : "undecodable");
            for (String key : List.of("bytes", "length", "mnemonic", "raw_disassembly")) result.add(key, JsonNull.INSTANCE);
        } else {
            result.addProperty("status", "decoded");
            result.addProperty("bytes", java.util.HexFormat.of().formatHex(instruction.getBytes()));
            result.addProperty("length", instruction.getLength());
            result.addProperty("mnemonic", instruction.getMnemonicString());
            result.addProperty("raw_disassembly", instruction.toString());
            RefType type = instruction.getFlowType();
            JsonObject listingFlow = new JsonObject();
            listingFlow.addProperty("source", unlisted ? "ghidra-byte-decoder-flow-type" : "ghidra-listing-flow-type");
            listingFlow.addProperty("value", type.getName());
            flowEvidence.add(listingFlow);
            boolean decodedReturn = false;
            for (PcodeOp operation : instruction.getPcode()) {
                if (operation.getOpcode() != PcodeOp.RETURN) continue;
                decodedReturn = true;
                JsonObject returnEvidence = new JsonObject();
                returnEvidence.addProperty("source", unlisted ? "ghidra-byte-decoder-pcode" : "ghidra-instruction-pcode");
                returnEvidence.addProperty("value", operation.getMnemonic());
                flowEvidence.add(returnEvidence);
            }
            flow.addProperty("kind", type.isCall() ? "call" : type.isJump() ? "jump" : decodedReturn ? "return" : type.isTerminal() ? "terminal" : "fallthrough");
            flow.addProperty("conditional", type.isConditional());
            flow.addProperty("computed", type.isComputed());
            if (!type.isComputed()) for (Address target : instruction.getFlows()) destinations.add(canonicalAddress(target));
            if (!unlisted) for (Reference reference : instruction.getReferencesFrom()) references.add(instructionReference(reference));
            for (int index = 0; index < instruction.getNumOperands(); index++) {
                JsonObject operand = new JsonObject();
                operand.addProperty("index", index);
                operand.addProperty("raw", instruction.getDefaultOperandRepresentation(index));
                operand.addProperty("provider_type", instruction.getOperandType(index));
                operand.addProperty("memory_addressing", "unavailable");
                JsonArray components = new JsonArray();
                for (Object object : instruction.getOpObjects(index)) {
                    JsonObject component = new JsonObject();
                    component.addProperty("text", object.toString());
                    component.add("value", JsonNull.INSTANCE);
                    component.add("bit_width", JsonNull.INSTANCE);
                    if (object instanceof Register register) {
                        component.addProperty("kind", "register");
                        component.addProperty("value", register.getName());
                        component.addProperty("bit_width", register.getBitLength());
                    } else if (object instanceof Scalar scalar) {
                        component.addProperty("kind", "immediate");
                        component.addProperty("value", "0x" + Long.toUnsignedString(scalar.getUnsignedValue(), 16));
                        component.addProperty("bit_width", scalar.bitLength());
                    } else if (object instanceof Address target) {
                        component.addProperty("kind", "address");
                        component.addProperty("value", canonicalAddress(target));
                    } else component.addProperty("kind", "unknown");
                    components.add(component);
                }
                operand.add("components", components);
                operands.add(operand);
            }
        }
        flow.add("direct_destinations", destinations);
        flow.add("classification_evidence", flowEvidence);
        result.add("operands", operands);
        result.add("flow", flow);
        result.add("references", references);
        if (instruction != null && instruction.getFlowType().isCall())
            result.add("call_preparation", callPreparation(instruction, function, unlisted));
        if (includeIncoming) {
            TreeMap<String, Reference> incoming = new TreeMap<>();
            ReferenceIterator incomingIterator = currentProgram.getReferenceManager().getReferencesTo(address);
            while (incomingIterator.hasNext()) {
                monitor.checkCancelled();
                addReference(incoming, incomingIterator.next());
            }
            List<Reference> orderedIncoming = new ArrayList<>(incoming.values());
            orderedIncoming.sort(REFERENCE_ORDER);
            JsonArray incomingReferences = new JsonArray();
            for (Reference reference : orderedIncoming) incomingReferences.add(instructionReference(reference));
            result.add("incoming_references", incomingReferences);
        }
        List<String> limitations = new ArrayList<>(List.of("Operand components are Ghidra decoder tokens; effective memory base/index/displacement roles and per-instruction context mode are unavailable. The mode field is the program language variant."));
        if (decodeUnlisted) limitations.add("Opt-in unlisted decoding interprets aligned, initialized executable Program bytes without adding Listing instructions, functions, references or CFG edges. Existing instruction/data overlaps and cross-block instructions are not reinterpreted. Decoding does not prove reachability or identify a runtime CPU mode.");
        if (unlisted) limitations.add("Outgoing analyzed instruction references are unavailable for this detached decode; the empty references array does not establish their absence. Incoming references, when requested, are only existing ReferenceManager observations.");
        else if (instruction == null && !decodeUnlisted) limitations.add("No Listing instruction is present at this address. Unlisted Program bytes were not decoded; decode_unlisted explicitly opts into a detached byte interpretation.");
        if (flow.get("kind").getAsString().equals("terminal")) limitations.add("No RETURN operation was observed in the provider's instruction p-code; terminal classification remains generic.");
        result.add("limitations", GSON.toJsonTree(limitations));
        return result;
    }

    /** A deliberately narrow pattern, not a general reaching-definition or
     * ABI proof: MOV immediate immediately before a call, optionally separated
     * by one non-clobbering register MOV. No Program facts are changed. */
    private JsonObject callPreparation(Instruction call, Function owner, boolean unlisted) throws Exception {
        JsonObject result = new JsonObject();
        result.addProperty("provenance", "ghidra-aarch64-mov-call-preparation-v1");
        result.addProperty("scope", "observed-fallthrough-suffix");
        result.addProperty("status", "unresolved");
        result.addProperty("reason", "No supported adjacent immediate MOV preparation was established");
        JsonArray instructions = new JsonArray(), constants = new JsonArray();
        result.add("instructions", instructions);
        result.add("register_constants", constants);
        result.add("limitations", GSON.toJsonTree(List.of(
            "Conditional static instruction semantics: execution must reach the call through this exact fallthrough suffix. Unknown computed/bypass entries and incomplete analysis remain unproved.",
            "Only a directly adjacent immediate MOV, optionally followed by one register MOV, is supported. No general register, memory, ABI, type, target, reachability or runtime argument proof follows.",
            "Only X0-X7 constants are reported. X8 indirect results, Swift context registers and other hidden arguments are not modeled."
        )));
        if (!currentProgram.getLanguageID().getIdAsString().startsWith("AARCH64:LE:") || currentProgram.getDefaultPointerSize() != 8) {
            result.addProperty("status", "unsupported");
            result.addProperty("reason", "The call-preparation pattern supports little-endian AArch64 only");
            return result;
        }
        if (unlisted || owner == null) {
            result.addProperty("reason", "Listed instructions within one known function are required");
            return result;
        }
        Instruction nearest = currentProgram.getListing().getInstructionBefore(call.getAddress());
        if (!preparationMove(nearest) || !preparationFallthrough(nearest, call, owner)) return result;
        Instruction definition = nearest;
        boolean registerMove = preparationRegisterMove(nearest);
        if (registerMove) {
            definition = currentProgram.getListing().getInstructionBefore(nearest.getAddress());
            if (!preparationMove(definition) || !preparationFallthrough(definition, nearest, owner)) return result;
        }
        Register destination = preparationRegister(definition, 0);
        Long literal = preparationImmediate(definition);
        if (destination == null || literal == null) return result;
        String name = destination.getName().toLowerCase(Locale.ROOT);
        if (!name.matches("[xw][0-7]") || destination.getBitLength() != (name.startsWith("w") ? 32 : 64)) return result;
        String canonical = "x" + name.substring(1);
        if (registerMove) {
            if ((preparationBits(nearest) & 31) == (preparationBits(definition) & 31)) {
                result.addProperty("reason", "The intervening register MOV overwrites the candidate register");
                return result;
            }
        }
        // Known entries into the middle/end of this suffix invalidate its
        // interpretation at the call. An entry at the definition still executes it.
        if (preparationBypass(call, registerMove ? nearest : definition, owner) ||
            (registerMove && preparationBypass(nearest, definition, owner))) {
            result.addProperty("reason", "A known function/flow entry bypasses the immediate definition");
            return result;
        }
        for (Instruction item : registerMove ? List.of(definition, nearest) : List.of(definition)) {
            JsonObject source = new JsonObject();
            source.addProperty("address", canonicalAddress(item.getAddress()));
            source.addProperty("bytes", java.util.HexFormat.of().formatHex(item.getBytes()));
            source.addProperty("disassembly", item.toString());
            instructions.add(source);
        }
        long value = literal;
        if (name.startsWith("w")) value &= 0xffffffffL;
        JsonObject constant = new JsonObject();
        constant.addProperty("register", canonical);
        constant.addProperty("value_hex", "0x" + Long.toUnsignedString(value, 16));
        constant.addProperty("write_bits", destination.getBitLength());
        constant.addProperty("definition_address", canonicalAddress(definition.getAddress()));
        constants.add(constant);
        result.addProperty("status", "derived");
        result.add("reason", JsonNull.INSTANCE);
        return result;
    }

    private static Register preparationRegister(Instruction instruction, int index) {
        if (instruction == null || index >= instruction.getNumOperands()) return null;
        Object[] objects = instruction.getOpObjects(index);
        return objects.length == 1 && objects[0] instanceof Register register ? register : null;
    }

    private static Integer preparationBits(Instruction instruction) {
        if (instruction == null || instruction.getLength() != 4) return null;
        try {
            byte[] bytes = instruction.getBytes();
            return (bytes[0] & 255) | ((bytes[1] & 255) << 8) | ((bytes[2] & 255) << 16) | ((bytes[3] & 255) << 24);
        } catch (ghidra.program.model.mem.MemoryAccessException failure) { return null; }
    }

    /** Operand Scalars also represent lane indexes. Validate native encoding
     * and derive the complete MOV value from its bit fields instead. */
    private static Long preparationImmediate(Instruction instruction) {
        Integer encoded = preparationBits(instruction);
        Register destination = preparationRegister(instruction, 0);
        if (encoded == null || destination == null) return null;
        int bits = encoded, width = (bits >>> 31) == 0 ? 32 : 64;
        if (!destination.getName().equalsIgnoreCase((width == 32 ? "w" : "x") + (bits & 31))) return null;
        int family = bits & 0x7f800000;
        long value;
        if (family == 0x52800000 || family == 0x12800000) {
            int shift = ((bits >>> 21) & 3) * 16;
            if (shift >= width) return null;
            value = ((long)((bits >>> 5) & 65535)) << shift;
            if (family == 0x12800000) value = ~value;
        } else if (family == 0x32000000 && ((bits >>> 5) & 31) == 31) {
            int n = (bits >>> 22) & 1, imms = (bits >>> 10) & 63, immr = (bits >>> 16) & 63;
            int length = 31 - Integer.numberOfLeadingZeros((n << 6) | ((~imms) & 63));
            if (length < 1 || (width == 32 && n != 0)) return null;
            int element = 1 << length, levels = element - 1, ones = (imms & levels) + 1, rotate = immr & levels;
            if (element > width || ones == element) return null;
            long mask = element == 64 ? -1L : (1L << element) - 1;
            long unit = (1L << ones) - 1;
            if (rotate != 0) unit = element == 64 ? Long.rotateRight(unit, rotate) : ((unit >>> rotate) | (unit << (element - rotate))) & mask;
            value = 0;
            for (int offset = 0; offset < width; offset += element) value |= unit << offset;
        } else return null;
        return width == 32 ? value & 0xffffffffL : value;
    }

    private static boolean preparationRegisterMove(Instruction instruction) {
        Integer bits = preparationBits(instruction);
        // MOV register is ORR with Rn=ZR, no shift or inversion. Exclude
        // vector-lane moves and all other instructions sharing the alias.
        return bits != null && (bits & 0x7fe0ffe0) == 0x2a0003e0 &&
            preparationRegister(instruction, 0) != null && preparationRegister(instruction, 1) != null;
    }

    private static boolean preparationMove(Instruction instruction) {
        // Ghidra may print the native ORR-with-ZR encoding instead of its
        // MOV alias. The encoding validators, not mnemonic/operand count,
        // establish the supported write semantics.
        return instruction != null && instruction.getLength() == 4 &&
            preparationRegister(instruction, 0) != null &&
            (preparationImmediate(instruction) != null || preparationRegisterMove(instruction));
    }

    private static boolean preparationFallthrough(Instruction before, Instruction after, Function owner) {
        return before != null && before.getFallThrough() != null && before.getFallThrough().equals(after.getAddress()) &&
            owner.getBody().contains(before.getAddress()) && owner.getBody().contains(after.getAddress());
    }

    private boolean preparationBypass(Instruction instruction, Instruction predecessor, Function owner) throws Exception {
        if (owner.getEntryPoint().equals(instruction.getAddress())) return true;
        ReferenceIterator incoming = currentProgram.getReferenceManager().getReferencesTo(instruction.getAddress());
        while (incoming.hasNext()) {
            monitor.checkCancelled();
            Reference reference = incoming.next();
            if (reference.getReferenceType().isFlow() && !reference.getFromAddress().equals(predecessor.getAddress())) return true;
        }
        return false;
    }

    private JsonObject resolveNativeCallTargets(JsonObject params) throws Exception {
        requireKeys(params, Set.of("document", "address"));
        JsonObject instruction = inspectNativeInstruction(params, false);
        JsonObject result = new JsonObject();
        result.add("call_site", instruction.get("address"));
        result.add("procedure", instruction.get("procedure"));
        JsonArray targets = new JsonArray();
        JsonObject flow = instruction.getAsJsonObject("flow");
        boolean decoded = instruction.get("status").getAsString().equals("decoded");
        boolean call = flow.get("kind").getAsString().equals("call");
        boolean computed = flow.get("computed").getAsBoolean();
        Map<String, JsonArray> byTarget = new TreeMap<>();
        if (call) for (JsonElement element : instruction.getAsJsonArray("references")) {
            JsonObject reference = element.getAsJsonObject();
            if (reference.get("call").getAsBoolean())
                byTarget.computeIfAbsent(reference.get("target_address").getAsString(), ignored -> new JsonArray()).add(reference);
        }
        boolean ambiguous = byTarget.size() > 1;
        for (Map.Entry<String, JsonArray> entry : byTarget.entrySet()) {
            JsonObject target = new JsonObject();
            target.addProperty("address", entry.getKey());
            Address address = tryParseAddress(entry.getKey());
            Function function = address == null ? null : currentProgram.getFunctionManager().getFunctionAt(address);
            target.add("procedure", function == null ? JsonNull.INSTANCE : GSON.toJsonTree(canonicalAddress(function.getEntryPoint())));
            target.addProperty("status", ambiguous ? "candidate" : computed ? "resolved-indirect" : "direct");
            target.addProperty("basis", "provider-reference");
            target.add("references", entry.getValue());
            targets.add(target);
        }
        result.addProperty("status", !decoded ? "unavailable" : !call ? "not-call" : ambiguous ? "ambiguous" : targets.size() == 0 ? "unresolved" : computed ? "resolved-indirect" : "direct");
        result.addProperty("mechanism", !call ? "unavailable" : computed ? "computed" : "direct");
        result.add("targets", targets);
        result.add("limitations", GSON.toJsonTree(List.of("Targets are static Ghidra ReferenceManager call-reference observations. Computed calls without call references remain unresolved; a resolved reference is not proof of runtime execution.", "Objective-C, Swift, vtable and closure mechanisms are not identified by this reference-only boundary.")));
        return result;
    }

    private JsonArray xrefs(JsonObject params) throws Exception {
        requireKeys(params, Set.of("document", "address"));
        requireDocument(params);
        Address address = requireAddress(params, "address");
        ReferenceIterator references = currentProgram.getReferenceManager().getReferencesTo(address);
        Set<Address> sources = new HashSet<>();
        while (references.hasNext()) {
            monitor.checkCancelled();
            Reference reference = references.next();
            if (reference.isEntryPointReference()) {
                continue;
            }
            sources.add(reference.getFromAddress());
            }
        List<Address> ordered = new ArrayList<>(sources);
        ordered.sort(Address::compareTo);
        JsonArray result = new JsonArray();
        for (Address source : ordered) {
            result.add(canonicalAddress(source));
        }
        return result;
    }

    private void invalidateAnalysisCaches() {
        nameInventory = null;
        procedureInventory = null;
        stringInventory = null;
        if (decompiler != null) decompiler.flushCache();
    }

    private JsonObject annotationReadback(Function function) {
        Address entry = function.getEntryPoint();
        JsonObject value = new JsonObject();
        value.addProperty("address", canonicalAddress(entry));
        value.addProperty("name", procedureName(function));
        value.addProperty("comment", currentProgram.getListing().getComment(CommentType.PRE, entry));
        value.addProperty("inline_comment", currentProgram.getListing().getComment(CommentType.EOL, entry));
        // The formal prototype omits storage-derived parameters. It reparses as a
        // signature edit when its function and type names are C identifiers.
        value.addProperty("signature", function.getSignature(true).getPrototypeString(false));
        value.addProperty("signature_source", normalizedSource(function.getSignatureSource()));
        value.addProperty("calling_convention", function.getCallingConventionName());
        return value;
    }

    private JsonObject annotateNativeFunction(JsonObject params) throws Exception {
        if (!Set.of("procedure", "name", "comment", "inline_comment", "signature", "signature_max_utf16",
                    "parenthesis_max_depth")
                .containsAll(params.keySet()))
            throw new RequestFailure("invalid_request", "Unknown function annotation field");
        if (!params.has("name") && !params.has("comment") && !params.has("inline_comment") && !params.has("signature"))
            throw new RequestFailure("invalid_request", "Supply at least one annotation change");
        if (!params.has("signature") && (params.has("signature_max_utf16") || params.has("parenthesis_max_depth")))
            throw new RequestFailure("invalid_request", "Signature bounds require signature");
        Function function = resolveProcedure(requireString(params, "procedure"));
        Address entry = function.getEntryPoint();
        if (function.isExternal() || !currentProgram.getMemory().contains(entry))
            throw new RequestFailure("invalid_request", "Annotations require a local function entry: " + canonicalAddress(entry));
        for (String field : List.of("name", "comment", "inline_comment")) {
            if (params.has(field)) validateAnnotationText(requireText(params, field), field);
        }
        int signatureBound = callerCTextBound(
            params, "signature_max_utf16", DEFAULT_FUNCTION_SIGNATURE_UTF16, MAX_FUNCTION_SIGNATURE_UTF16);
        int parenthesisBound = callerParenthesisBound(params);
        int transaction = currentProgram.startTransaction("REA+ function annotations");
        boolean commit = false;
        try {
            // Ghidra's parser writes the database (see parseCallerC), so it runs inside this rollback.
            SignatureEdit signature = params.has("signature")
                ? parseFunctionSignature(function, requireText(params, "signature"), signatureBound, parenthesisBound)
                : null;
            FunctionDefinitionDataType prototype = signature == null ? null : signature.prototype();
            String leafName = params.has("name")
                ? symbolLeafName(function.getSymbol(), requireString(params, "name")) : null;
            // Validate edits through Ghidra's own setters, including name rules.
            // A later invalid name must roll back earlier comment writes.
            for (String field : List.of("comment", "inline_comment")) {
                if (params.has(field)) {
                    String text = requireText(params, field);
                    CommentType type = field.equals("comment") ? CommentType.PRE : CommentType.EOL;
                    currentProgram.getListing().setComment(entry, type, text.isEmpty() ? null : text);
                }
            }
            if (params.has("name"))
                function.setName(leafName, SourceType.USER_DEFINED);
            if (prototype != null) applyFunctionSignature(function, prototype);
            monitor.checkCancelled();
            invalidateAnalysisCaches();
            JsonObject readback = annotationReadback(function);
            for (String field : List.of("name", "comment", "inline_comment")) {
                if (!params.has(field)) continue;
                String requested = requireText(params, field);
                JsonElement measured = readback.get(field);
                String expected = field.equals("name") ? leafName : requested.isEmpty() ? null : requested;
                String observed = field.equals("name") ? function.getName() :
                    (measured.isJsonNull() ? null : measured.getAsString());
                if (!java.util.Objects.equals(expected, observed))
                    throw new RequestFailure("annotation_readback_mismatch", "Annotation readback differs for " + field + " at " + canonicalAddress(entry));
            }
            JsonObject query = new JsonObject();
            query.addProperty("procedure", canonicalAddress(entry));
            JsonObject result = new JsonObject();
            result.add("annotations", readback);
            result.add("dossier", analyzeFunction(query));
            if (signature != null && !signature.droppedQualifiers().isEmpty())
                result.add("dropped_qualifiers", signature.droppedQualifiers());
            JsonObject effects = new JsonObject();
            effects.addProperty("scope", "session-analysis-database");
            effects.addProperty("source_bytes_modified", false);
            effects.addProperty("persists_after_close", false);
            result.add("effects", effects);
            monitor.checkCancelled();
            commit = true;
            return result;
        }
        catch (ghidra.util.exception.InvalidInputException | ghidra.util.exception.DuplicateNameException exception) {
            throw new RequestFailure("invalid_function_name", "Invalid function name at " + canonicalAddress(entry) + ": " + safeMessage(exception));
        }
        finally {
            currentProgram.endTransaction(transaction, commit);
            // Rollback also invalidates inventory and decompiler views.
            invalidateAnalysisCaches();
        }
    }

    // Ghidra's C parser cannot be cancelled, so REA bounds the text it parses.
    // The upstream 12.2 probes found cubic pointer-declarator cost (about 7 s at
    // 8192 UTF-16 units, 100 s at 16384). Keep that conservative admission guard;
    // this port independently qualifies 12.1.4, not those upstream timings.
    // The public per-call bound may be lowered. Definitions admit only literal
    // constants and one function-pointer level, so nested expressions never parse.
    private static final int MIN_C_TEXT_UTF16 = 1;
    private static final int DEFAULT_FUNCTION_SIGNATURE_UTF16 = 2048;
    private static final int MAX_FUNCTION_SIGNATURE_UTF16 = 4096;
    private static final int MIN_C_PARENTHESIS_DEPTH = 1;
    private static final int DEFAULT_C_PARENTHESIS_DEPTH = 8;
    private static final int MAX_C_PARENTHESIS_DEPTH = 12;
    private static final int DEFAULT_TYPE_DECLARATIONS_UTF16 = 4096;
    private static final int MAX_TYPE_DECLARATIONS_UTF16 = 8192;
    /** Accepted caller C and the qualifiers Ghidra's types cannot record. */
    /**
     * soleParameterIdentifiers: identifiers that are a whole parameter slot,
     * such as a and b in f(a, b). Ghidra types such a name undefined when it
     * names no type, as in a K&R identifier list, which no parsed fact records.
     */
    private record ParsedCallerC(CParser parser, JsonArray droppedQualifiers, Set<String> soleParameterIdentifiers) {}
    // Data types carry no SourceType; this category is the persisted mark of caller authorship.
    private static final CategoryPath CALLER_DEFINED_TYPES = new CategoryPath("/rea_caller_defined");
    /** A token Ghidra's C parser consumes without applying, and what REA does with it. */
    private record UnappliedCToken(Pattern spelling, String construct, String droppedQualifier) {
        boolean refused() { return droppedQualifier == null; }
    }

    private static UnappliedCToken refusedC(String spelling, String construct) {
        return new UnappliedCToken(Pattern.compile(spelling), construct, null);
    }

    private static UnappliedCToken droppedC(String spelling, String qualifier) {
        return new UnappliedCToken(Pattern.compile(spelling), null, qualifier);
    }

    /**
     * Every token Ghidra 12.2's C.jj grammar accepts and then ignores, in that
     * grammar's own spellings (its token regular expressions). REA refuses a
     * token whose meaning would be lost, such as a pointer width, an attribute
     * or a storage class, and reports a pure qualifier that changes neither
     * layout nor storage as dropped. Every other C.jj keyword is applied: base
     * types (including __int8..__int64, _Bool and _*signed), struct, union,
     * enum and typedef, calling conventions, _Noreturn, _Alignof and sizeof.
     * Types the parser invents for an undefined name are a parse result, not a
     * token; requireNoInventedTypes refuses those.
     */
    private static final List<UnappliedCToken> UNAPPLIED_C_TOKENS = List.of(
        // TypeQualifier: consumed without a Ghidra representation.
        droppedC("_*const", "const"),
        droppedC("_*volatile_*", "volatile"),
        droppedC("_+restrict", "restrict"),
        droppedC("__unaligned", "__unaligned"),
        droppedC("__w64", "__w64"),
        refusedC("__ptr32|__ptr64", "the pointer-width qualifier %s (Ghidra stores a native-width pointer)"),
        refusedC("__near|__far", "the pointer qualifier %s (Ghidra ignores it)"),
        // AttributeSpec, DeclSpec and AlignmentSpecifier: parsed and discarded.
        refusedC("__attribute_*|__declspec|__readableTo|_Alignas|alignas|__packed|__packed__|packed|_*asm_*|_+extension_*",
            "the attribute or extension %s"),
        refusedC("\\[\\[", "a [[...]] attribute"),
        // StorageClassSpecifier and function specifiers: no storage or linkage in a type.
        refusedC("static|extern|register|auto|_Thread_local|thread_local|_*(?:inline|forceinline)_*", "the specifier %s"),
        // Pragma operators, assertions and lexer states whose text is skipped.
        // Ghidra applies a pack through the operator but skips any other pragma; REA admits one spelling.
        refusedC("__pragma|_Pragma", "the pragma operator %s (write #pragma pack instead)"),
        refusedC("_Static_assert|static_assert", "the static assertion %s (Ghidra does not store it)"),
        refusedC("@", "an Objective-C @ directive (Ghidra skips its text)"),
        refusedC("\\\\", "a backslash (Ghidra's parser skips it)"));

    private static UnappliedCToken unappliedC(String token) {
        for (UnappliedCToken rule : UNAPPLIED_C_TOKENS)
            if (rule.spelling().matcher(token).matches()) return rule;
        return null;
    }

    private static boolean isCallerDefinedType(DataType type) {
        CategoryPath category = type.getCategoryPath();
        return category != null && category.isAncestorOrSelf(CALLER_DEFINED_TYPES);
    }

    private static RequestFailure refusedConstruct(String code, String field, String construct, int line, int column) {
        return new RequestFailure(code, field + " contains " + construct + " at line " + line + ", column " + column +
            "; Ghidra's C parser would not apply it as written, so nothing was changed");
    }

    /** One token of caller C text and where it starts in the caller's own lines. */
    private record CToken(String text, int line, int column) {
        boolean is(String expected) { return text.equals(expected); }
        boolean isIdentifier() { return isCIdentifierStart(text.charAt(0)); }
    }

    // C.jj's LETTER: identifiers may hold $, as in its IDENTIFIER token.
    private static boolean isCIdentifierStart(char character) {
        return Character.isLetter(character) || character == '_' || character == '$';
    }

    /**
     * The one reader of caller C text. Tokens are identifiers, numbers or
     * single characters; comments, and the byte-order mark C.jj skips, read as
     * whitespace. CR, LF and CRLF each
     * end one line, as in Ghidra's own C parser, so positions name the
     * caller's text. A string or character literal is refused here, so no
     * later check can mistake its contents for code.
     */
    private static final class CTokenizer {
        private final String text;
        private final String field;
        private final String code;
        private int index;
        private int line = 1;
        private int lineStart;
        /** The text ends inside a line comment, which would swallow anything appended on its line. */
        private boolean endsInLineComment;

        CTokenizer(String text, String field, String code) {
            this.text = text;
            this.field = field;
            this.code = code;
        }

        private static boolean isLineBreak(char character) {
            return character == '\n' || character == '\r';
        }

        /** Step over one UTF-16 unit, or one CRLF pair, counting line breaks. */
        private void advance() {
            char character = text.charAt(index++);
            if (character == '\r' && index < text.length() && text.charAt(index) == '\n') index++;
            if (isLineBreak(character)) {
                line++;
                lineStart = index;
            }
        }

        /**
         * Skip whitespace and comments up to the next token. Returns false at
         * the end of the text or, within a directive (lineEnds), at a line
         * break; a block comment that crosses one there is refused, since it
         * would carry the directive onto another line.
         */
        private boolean skipToToken(boolean lineEnds) {
            while (index < text.length()) {
                char character = text.charAt(index);
                int startLine = line, column = index - lineStart + 1;
                if (lineEnds && isLineBreak(character)) return false;
                if (Character.isWhitespace(character) || character == '\ufeff') {
                    advance();
                    continue;
                }
                if (text.startsWith("//", index)) {
                    while (index < text.length() && !isLineBreak(text.charAt(index))) index++;
                    endsInLineComment = index == text.length();
                    continue;
                }
                if (text.startsWith("/*", index)) {
                    int close = text.indexOf("*/", index + 2);
                    int stop = close < 0 ? text.length() : close + 2;
                    while (index < stop) advance();
                    if (lineEnds && line != startLine)
                        throw refusedConstruct(code, field,
                            "a block comment that continues a directive onto another line", startLine, column);
                    continue;
                }
                return true;
            }
            return false;
        }

        /**
         * The next token, or null at the end of the text or a directive's line.
         * Iterative throughout: caller text cannot deepen the stack.
         */
        CToken next(boolean lineEnds) {
            if (!skipToToken(lineEnds)) return null;
            char character = text.charAt(index);
            int tokenLine = line, column = index - lineStart + 1;
            if (character == '"' || character == '\'')
                throw refusedConstruct(code, field, "a string or character literal", tokenLine, column);
            int stop = index + 1;
            if (isCIdentifierStart(character) || Character.isDigit(character))
                while (stop < text.length() &&
                        (isCIdentifierStart(text.charAt(stop)) || Character.isDigit(text.charAt(stop)))) stop++;
            String token = text.substring(index, stop);
            index = stop;
            // C.jj reads "[" "[" as an attribute, with anything skippable between.
            if (token.equals("[")) {
                int savedIndex = index, savedLine = line, savedLineStart = lineStart;
                boolean savedEnds = endsInLineComment;
                if (skipToToken(lineEnds) && text.charAt(index) == '[') {
                    index++;
                    return new CToken("[[", tokenLine, column);
                }
                index = savedIndex;
                line = savedLine;
                lineStart = savedLineStart;
                endsInLineComment = savedEnds;
            }
            return new CToken(token, tokenLine, column);
        }
    }

    /** What the tokenizer observed in admitted caller C, directives excluded. */
    private record AdmittedCallerC(JsonArray droppedQualifiers, boolean terminated, boolean endsInLineComment,
        Set<String> soleParameterIdentifiers) {}

    // Ghidra reads a pack value with Integer.parseInt and, on overflow, keeps the
    // packing already in effect. A decimal literal is admitted only when that parse accepts it.
    private static final Pattern PACK_VALUE = Pattern.compile("0|[1-9][0-9]*");

    private static boolean ghidraPackDecimal(String text) {
        if (!PACK_VALUE.matcher(text).matches()) return false;
        try {
            Integer.parseInt(text);
            return true;
        } catch (NumberFormatException overflow) {
            return false;
        }
    }

    /**
     * Whether Ghidra 12.2's PragmaSpecifier applies these #pragma pack operands
     * as C does, tracking the labels pushed so far. It ignores a bare (push),
     * so its pop would restore nothing; a pop with nothing pushed keeps the
     * current packing; and a plain pop keeps popping past labelled entries
     * until it finds an unlabelled one. Admitted: (), (n), (push, n),
     * (push, id), (push, id, n), (pop) over an unlabelled push and
     * (pop, id) over a push of id.
     */
    private static boolean appliedPackOperands(List<CToken> operands, ArrayDeque<String> labels) {
        List<String> texts = operands.stream().map(CToken::text).toList();
        java.util.function.Predicate<String> value = ReaGhidraBridge::ghidraPackDecimal;
        java.util.function.Predicate<String> label = text -> isCIdentifierStart(text.charAt(0)) &&
            !text.equals("push") && !text.equals("pop");
        boolean push = !texts.isEmpty() && texts.get(0).equals("push");
        boolean pop = !texts.isEmpty() && texts.get(0).equals("pop");
        switch (texts.size()) {
            case 0:
                return true;
            case 1:
                if (value.test(texts.get(0))) return true;
                if (!pop || !"".equals(labels.peek())) return false;
                labels.pop();
                return true;
            case 3:
                if (!texts.get(1).equals(",")) return false;
                if (push && (value.test(texts.get(2)) || label.test(texts.get(2)))) {
                    labels.push(value.test(texts.get(2)) ? "" : texts.get(2));
                    return true;
                }
                if (!pop || !label.test(texts.get(2)) || !labels.contains(texts.get(2))) return false;
                while (!labels.pop().equals(texts.get(2))) { }
                return true;
            case 5:
                if (!push || !texts.get(1).equals(",") || !label.test(texts.get(2)) ||
                        !texts.get(3).equals(",") || !value.test(texts.get(4))) return false;
                labels.push(texts.get(2));
                return true;
            default:
                return false;
        }
    }

    /**
     * Admit one directive from the tokens after its #. Only a declarations
     * text's #pragma pack in a form Ghidra applies is admitted. C.jj reads
     * "#pragma" as one token and "#" followed by a space as a line marker
     * whose text it skips, so the name must follow # directly.
     */
    private static void admitCallerCDirective(
            CTokenizer tokens, CToken hash, String field, boolean declarations, String code, ArrayDeque<String> packLabels) {
        CToken first = tokens.next(true);
        String name = first == null ? "" : first.text();
        boolean adjacent = first != null && first.line() == hash.line() && first.column() == hash.column() + 1;
        // Any other directive is refused by its name, before its operands are read.
        List<CToken> directive = new ArrayList<>();
        if (declarations && adjacent && name.equals("pragma"))
            for (CToken token = tokens.next(true); token != null; token = tokens.next(true)) directive.add(token);
        boolean pack = directive.size() >= 3 && directive.get(0).is("pack") && directive.get(1).is("(") &&
            directive.get(directive.size() - 1).is(")") &&
            appliedPackOperands(directive.subList(2, directive.size() - 1), packLabels);
        if (!adjacent && first != null)
            throw refusedConstruct(code, field, "# separated from its directive name (Ghidra reads it as a line marker)",
                hash.line(), hash.column());
        if (!pack && !directive.isEmpty() && directive.get(0).is("pack"))
            throw refusedConstruct(code, field, "#pragma pack with operands Ghidra ignores or reads differently " +
                "(it applies (), (n), (push, n), (push, id), (push, id, n) with a decimal n from 0 through 2147483647, (pop) over an unlabelled push and (pop, id) over a push of id)",
                hash.line(), hash.column());
        if (!pack)
            throw refusedConstruct(code, field, "the directive #" + name +
                (name.equals("pragma") ? " (only #pragma pack is applied)" : ""), hash.line(), hash.column());
    }

    // One decimal or hex integer literal with no suffix, read the same way by C and by Ghidra.
    private static final Pattern C_PLAIN_INTEGER = Pattern.compile("0|[1-9][0-9]*|0[xX][0-9a-fA-F]+");

    /**
     * The value of one constant expression (an enum value, array size or
     * bit-field width), admitted only as a single decimal or hex integer
     * literal within int, optionally negated. Ghidra 12.2 evaluates C constant
     * expressions with its own rules: names, casts and sizeof stay unevaluated
     * and default, values outside int are truncated, and comparisons and
     * unsigned arithmetic differ from C (~0U >> 1 is -1). Emulating C against
     * that evaluator is an open-ended set of mismatches, so anything but one
     * literal is refused at its position and the caller writes the value.
     */
    /** Admit the next token of a constant expression as it is read, so a refusal names the first token that leaves the form. */
    private static void admitConstantToken(List<CToken> expression, CToken token, String field, String code) {
        boolean admitted = expression.isEmpty()
            ? token.is("-") || C_PLAIN_INTEGER.matcher(token.text()).matches()
            : expression.size() == 1 && expression.get(0).is("-") && C_PLAIN_INTEGER.matcher(token.text()).matches();
        if (!admitted)
            throw refusedConstruct(code, field, "the constant expression token " + token.text() +
                " (Ghidra evaluates C constant expressions differently from C; write the computed value as one " +
                "decimal or hex integer literal, optionally negated, without suffixes)", token.line(), token.column());
    }

    /** The value of an admitted constant expression; a value outside int, which Ghidra would truncate, is refused. */
    private static long admitConstantExpression(List<CToken> tokens, String field, String code) {
        CToken literal = tokens.get(tokens.size() - 1);
        if (literal.is("-"))
            throw refusedConstruct(code, field, "a lone - as a constant expression", literal.line(), literal.column());
        boolean negative = tokens.size() == 2;
        String digits = literal.text();
        java.math.BigInteger value = digits.startsWith("0x") || digits.startsWith("0X")
            ? new java.math.BigInteger(digits.substring(2), 16) : new java.math.BigInteger(digits);
        if (negative) value = value.negate();
        if (value.compareTo(java.math.BigInteger.valueOf(Integer.MIN_VALUE)) < 0 ||
                value.compareTo(java.math.BigInteger.valueOf(Integer.MAX_VALUE)) > 0)
            throw refusedConstruct(code, field, "the literal " + (negative ? "-" : "") + digits +
                ", outside int (Ghidra truncates it; write a value within int)", literal.line(), literal.column());
        return value.longValue();
    }

    private static void endParameterSlot(List<CToken> slot, Set<String> soleParameters) {
        if (slot.size() == 1 && slot.get(0).isIdentifier()) soleParameters.add(slot.get(0).text());
        slot.clear();
    }

    // A definition's ret (*name)(parameters) declarator, read one token at a time.
    private static final int FN_NONE = 0, FN_POINTER = 1, FN_NAME = 2, FN_AFTER_NAME = 3,
        FN_OPEN_PARAMETERS = 4, FN_PARAMETERS = 5;
    // C.jj's calling-convention tokens. Ghidra applies one before the declarator's
    // parenthesis and drops one inside it (Ghidra 12.2, probed).
    private static final Pattern C_CALLING_CONVENTION =
        Pattern.compile("_+(?:cdecl|stdcall|fastcall|vectorcall|rustcall|pascal)");

    /**
     * The next position in a function-pointer declarator. Ghidra 12.2 stores
     * ret (*name)(parameters), its pointer-to-pointer and array forms, with
     * the return type, parameters and varargs as written. It drops a calling
     * convention inside the parenthesis, and a parameter that is itself a
     * function declarator gets a function type named after the parameter, so
     * both are refused; a typedef of the inner function pointer is admitted.
     */
    private static int nextFunctionDeclarator(int position, CToken token, CToken opening, String field, String code) {
        String text = token.text();
        int line = token.line(), column = token.column();
        if ((position == FN_POINTER || position == FN_NAME) && C_CALLING_CONVENTION.matcher(text).matches())
            throw refusedConstruct(code, field, "the calling convention " + text + " inside a function-pointer " +
                "declarator (Ghidra drops it there; write it before the parenthesis, as in int " + text + " (*name)(int))",
                line, column);
        return switch (position) {
            case FN_NONE -> FN_POINTER;
            case FN_POINTER -> {
                // Reported at the parenthesis itself, the construct that is not admitted.
                if (!text.equals("*"))
                    throw refusedConstruct(code, field, "a parenthesis that does not open a function pointer (*name) " +
                        "(grouped declarators and function types are not admitted; a definition admits only " +
                        "ret (*name)(parameters))", opening.line(), opening.column());
                yield FN_NAME;
            }
            case FN_NAME -> {
                // Further stars and the dropped qualifiers reported above keep the declarator open.
                if (text.equals("*") || unappliedC(text) != null) yield FN_NAME;
                if (!token.isIdentifier())
                    throw refusedConstruct(code, field, "a function-pointer declarator without a member or typedef name",
                        line, column);
                yield FN_AFTER_NAME;
            }
            case FN_AFTER_NAME -> {
                if (text.equals("[")) yield FN_AFTER_NAME;
                if (!text.equals(")"))
                    throw refusedConstruct(code, field, "a function-pointer declarator that is not (*name) or (*name[N])",
                        line, column);
                yield FN_OPEN_PARAMETERS;
            }
            case FN_OPEN_PARAMETERS -> {
                if (!text.equals("("))
                    throw refusedConstruct(code, field, "a function-pointer declarator without a parameter list",
                        line, column);
                yield FN_PARAMETERS;
            }
            default -> {
                if (text.equals(")")) yield FN_NONE;
                if (text.equals("("))
                    throw refusedConstruct(code, field, "a parenthesis in a function-pointer parameter list (one function-" +
                        "pointer level is admitted; typedef the inner function pointer and use its name)", line, column);
                if (Set.of("{", "}", ";", "=", ":").contains(text))
                    throw refusedConstruct(code, field, "'" + text + "' in a function-pointer parameter list", line, column);
                yield FN_PARAMETERS;
            }
        };
    }

    /**
     * Tokenize caller C once, before the parser sees it: refuse every construct Ghidra's parser accepts and drops.
     * Admit only struct, union, enum and typedef definitions and #pragma pack,
     * with parentheses only in member or typedef function-pointer declarators.
     */
    private static AdmittedCallerC admitCallerC(
            String text, String field, boolean declarations, String code, int maxParenthesisDepth) {
        final int start = 0, tag = 1, named = 2, body = 3, afterBody = 4, typedef = 5;
        int state = start;
        int parentheses = 0, braces = 0;
        // The deepest nesting in the whole text, so a refusal reports the depth to admit.
        int deepest = 0, beyondLine = 0, beyondColumn = 0;
        // A signature's parameter index: -1 before its parameter list opens, the return type.
        int parameter = -1;
        boolean parametersClosed = false;
        JsonArray dropped = new JsonArray();
        String previous = "";
        String definition = "";
        boolean ended = false;
        CTokenizer tokens = new CTokenizer(text, field, code);
        // Labels of the #pragma pack pushes admitted so far, innermost first.
        ArrayDeque<String> packLabels = new ArrayDeque<>();
        // Declarations: whether each open brace is an enum body, the constant
        // expression being read, and the next implicit enumerator value.
        ArrayDeque<Boolean> enumBodies = new ArrayDeque<>();
        boolean enumPending = false;
        List<CToken> expression = null;
        Set<String> expressionEnds = Set.of();
        boolean enumExpression = false;
        Long explicitEnumValue = null;
        CToken enumerator = null;
        long nextEnumValue = 0;
        // Declarations: position within a ret (*name)(parameters) declarator.
        int declarator = FN_NONE;
        CToken declaratorOpening = null;
        boolean functionParameters = false;
        // The tokens of the parameter slot being read, of a signature or a function pointer.
        List<CToken> slot = new ArrayList<>();
        Set<String> soleParameters = new HashSet<>();
        for (CToken next = tokens.next(false); next != null; next = tokens.next(false)) {
            String token = next.text();
            int line = next.line(), column = next.column();
            if (next.is("#")) {
                admitCallerCDirective(tokens, next, field, declarations, code, packLabels);
                continue;
            }
            if (!declarations && token.equals("typedef"))
                throw refusedConstruct(code, field, "the specifier typedef", line, column);
            if (declarations && token.equals("_Noreturn"))
                throw refusedConstruct(code, field, "_Noreturn (Ghidra does not store it on a function-pointer type)", line, column);
            UnappliedCToken unapplied = unappliedC(token);
            if (unapplied != null && unapplied.refused())
                throw refusedConstruct(code, field, String.format(unapplied.construct(), token) +
                    (declarations && unapplied.construct().startsWith("the attribute") ? " (use #pragma pack for packing)" : ""),
                    line, column);
            if (unapplied != null) {
                JsonObject qualifier = new JsonObject();
                qualifier.addProperty("qualifier", unapplied.droppedQualifier());
                qualifier.addProperty("line", line);
                qualifier.addProperty("column", column);
                if (!declarations)
                    qualifier.add("parameter_index", parameter < 0 || parametersClosed
                        ? JsonNull.INSTANCE : GSON.toJsonTree(parameter));
                dropped.add(qualifier);
            }
            if (ended && !token.equals(";"))
                throw refusedConstruct(code, field, "a second declaration", line, column);
            if (next.is("(") && ++parentheses > deepest) {
                deepest = parentheses;
                if (deepest == maxParenthesisDepth + 1) {
                    beyondLine = line;
                    beyondColumn = column;
                }
            }
            boolean slotOpen = !declarations && parameter >= 0 && !parametersClosed;
            if (!declarations && parentheses == 1 && !parametersClosed) {
                if (token.equals("(") && parameter < 0) parameter = 0;
                else if (token.equals(",")) {
                    parameter++;
                    endParameterSlot(slot, soleParameters);
                } else if (slotOpen && !token.equals(")")) slot.add(next);
            } else if (slotOpen && !token.equals(")")) slot.add(next);
            if (token.equals(")")) {
                if (!declarations && parentheses == 1 && parameter >= 0) {
                    parametersClosed = true;
                    endParameterSlot(slot, soleParameters);
                }
                parentheses = Math.max(0, parentheses - 1);
            }
            if (previous.equals("enum") && token.equals("{"))
                throw refusedConstruct(code, field, "an unnamed enum, which Ghidra would store under a generated name", line, column);
            if (!declarations) {
                if (previous.equals("(") && token.equals(")"))
                    throw refusedConstruct(code, field, "an empty parameter list (write (void) for no parameters)", line, column);
                if (token.equals("{"))
                    throw refusedConstruct(code, field, "a function body", line, column);
                if (token.equals("="))
                    throw refusedConstruct(code, field, "a default argument or initializer", line, column);
                if (previous.equals("(") && token.equals("*"))
                    throw refusedConstruct(code, field, "a function-pointer declarator", line, column);
                if (token.equals(";")) ended = true;
                previous = token;
                continue;
            }
            boolean top = braces == 0 && parentheses == 0;
            // Enum values, array sizes and bit-field widths are constant expressions
            // Ghidra evaluates itself; admitConstantExpression owns which ones it gets right.
            if (expression != null) {
                if (!expressionEnds.contains(token)) {
                    admitConstantToken(expression, next, field, code);
                    expression.add(next);
                } else {
                    Long value = expression.isEmpty() ? null : admitConstantExpression(expression, field, code);
                    if (enumExpression) explicitEnumValue = value;
                    expression = null;
                }
            } else if (declarator != FN_NONE || token.equals("(")) {
                boolean member = braces > 0 && Boolean.FALSE.equals(enumBodies.peek());
                boolean alias = state == typedef && braces == 0;
                if (declarator == FN_NONE && !(member || alias) ||
                        declarator == FN_NONE && !(previous.equals("*") || previous.equals(",") ||
                            isCIdentifierStart(previous.isEmpty() ? ' ' : previous.charAt(0))))
                    throw refusedConstruct(code, field, "a parenthesis outside a function-pointer declarator (a definition " +
                        "admits parentheses only in a member or typedef of the form ret (*name)(parameters))", line, column);
                if (declarator == FN_PARAMETERS && !token.equals(")") && !token.equals("(")) functionParameters = true;
                if (declarator == FN_PARAMETERS && token.equals(")") && !functionParameters)
                    throw refusedConstruct(code, field, "an empty parameter list (Ghidra stores () as (void); write " +
                        "(void) for a function without parameters)", line, column);
                if (declarator == FN_OPEN_PARAMETERS) functionParameters = false;
                if (declarator == FN_PARAMETERS) {
                    if (token.equals(",") || token.equals(")")) endParameterSlot(slot, soleParameters);
                    else slot.add(next);
                }
                if (declarator == FN_NONE) declaratorOpening = next;
                declarator = nextFunctionDeclarator(declarator, next, declaratorOpening, field, code);
                // Array sizes after the name and in parameters are the literal-only constants below.
                if (token.equals("[")) {
                    expression = new ArrayList<>();
                    enumExpression = false;
                    expressionEnds = Set.of("]");
                }
            } else if (token.equals("[") || (token.equals("=") && Boolean.TRUE.equals(enumBodies.peek())) ||
                    (token.equals(":") && Boolean.FALSE.equals(enumBodies.peek()) && !enumPending)) {
                expression = new ArrayList<>();
                enumExpression = token.equals("=");
                expressionEnds = token.equals("[") ? Set.of("]") : enumExpression ? Set.of(",", "}") : Set.of(";", ",");
            }
            boolean inEnum = Boolean.TRUE.equals(enumBodies.peek());
            if (inEnum && expression == null && next.isIdentifier() && (previous.equals("{") || previous.equals(",")))
                enumerator = next;
            // Ghidra numbers an enumerator without a value one past the previous, in int.
            if (inEnum && expression == null && enumerator != null && (token.equals(",") || token.equals("}"))) {
                long value = explicitEnumValue != null ? explicitEnumValue : nextEnumValue;
                if (value > Integer.MAX_VALUE)
                    throw refusedConstruct(code, field, "the enumerator " + enumerator.text() +
                        ", whose implicit value leaves int (Ghidra truncates it)", enumerator.line(), enumerator.column());
                nextEnumValue = value + 1;
                explicitEnumValue = null;
                enumerator = null;
            }
            if (token.equals("enum")) enumPending = true;
            if (token.equals(";")) enumPending = false;
            if (token.equals("{")) {
                enumBodies.push(enumPending);
                if (enumPending) nextEnumValue = 0;
                enumPending = false;
            }
            if (token.equals("}") && !enumBodies.isEmpty()) enumBodies.pop();
            if (token.equals("{")) braces++;
            if (token.equals("}")) braces = Math.max(0, braces - 1);
            switch (state) {
                case start -> {
                    if (token.equals("typedef")) state = typedef;
                    else if (token.equals("struct") || token.equals("union") || token.equals("enum")) state = tag;
                    else if (!token.equals(";"))
                        throw refusedConstruct(code, field,
                            "a declaration that is not a struct, union, enum or typedef definition (" + token + ")", line, column);
                }
                case tag -> {
                    if (!next.isIdentifier())
                        throw refusedConstruct(code, field, "an unnamed struct or union definition", line, column);
                    definition = token;
                    state = named;
                }
                case named -> {
                    if (token.equals("{")) state = body;
                    else if (token.equals(";")) state = start;
                    else throw refusedConstruct(code, field, "a variable declaration (" + token + ")", line, column);
                }
                case body -> {
                    if (braces == 0) state = afterBody;
                }
                case afterBody -> {
                    if (!token.equals(";"))
                        throw refusedConstruct(code, field,
                            "a variable or declarator (" + token + ") after the definition of " + definition, line, column);
                    state = start;
                }
                default -> {
                    if (top && token.equals(";")) state = start;
                    if (top && token.equals("="))
                        throw refusedConstruct(code, field, "an initializer", line, column);
                }
            }
            previous = token;
        }
        // Measured over the whole text, so the refusal names the depth that admits it.
        if (deepest > maxParenthesisDepth)
            throw new RequestFailure("parenthesis_depth_limit", field + " nests parentheses " + deepest +
                " levels deep, first beyond " + maxParenthesisDepth + " at line " + beyondLine + ", column " + beyondColumn + "; unchanged limits reproduce this refusal");
        return new AdmittedCallerC(dropped, ended, tokens.endsInLineComment, soleParameters);
    }

    /**
     * Ghidra 12.2 stores, names and compares a data type recursively through
     * its pointer, array, typedef and member chain. Measured on Ghidra 12.2
     * (macOS arm64): 1024 levels resolve, 2048 exhaust the stack inside
     * addDataType while its database lock is held, which leaves that lock held
     * and the Program unusable. REA refuses a type deeper than this, a
     * quarter of the last measured safe depth, before addDataType walks it.
     */
    private static final int MAX_C_TYPE_DEPTH = 256;

    /**
     * Refuse a parsed type whose longest pointer, array, typedef, bit-field
     * or member chain, including chains through existing database types,
     * exceeds MAX_C_TYPE_DEPTH. Iterative with memoized depths; a chain back
     * into a type still being walked (a self-referential pointer) adds no
     * depth, because Ghidra resolves that reference without recursing.
     */
    private static void requireBoundedTypeDepth(DataType root, String name, String field) {
        // The whole chain is measured, so the reported depth is the one compared with the limit.
        int depth = measuredTypeDepth(root, new IdentityHashMap<>());
        if (depth > MAX_C_TYPE_DEPTH)
            throw new RequestFailure("type_depth_limit", field + " defines " + name + ", chained " + depth +
                " levels deep through pointers, arrays, typedefs, members or existing database types");
    }

    private static int measuredTypeDepth(DataType root, Map<DataType, Integer> depths) {
        Set<DataType> open = java.util.Collections.newSetFromMap(new IdentityHashMap<>());
        ArrayDeque<DataType> stack = new ArrayDeque<>();
        stack.push(root);
        while (!stack.isEmpty()) {
            DataType type = stack.peek();
            if (depths.containsKey(type)) {
                stack.pop();
                continue;
            }
            List<DataType> children = cTypeChildren(type);
            boolean ready = true;
            if (open.add(type)) {
                for (DataType child : children)
                    if (child != null && !depths.containsKey(child) && !open.contains(child)) {
                        stack.push(child);
                        ready = false;
                    }
                if (!ready) continue;
            }
            int depth = 1;
            for (DataType child : children)
                if (child != null && depths.containsKey(child)) depth = Math.max(depth, depths.get(child) + 1);
            depths.put(type, depth);
            open.remove(type);
            stack.pop();
        }
        return depths.get(root);
    }

    private static List<DataType> cTypeChildren(DataType type) {
        if (type instanceof ghidra.program.model.data.Pointer pointer) return java.util.Collections.singletonList(pointer.getDataType());
        if (type instanceof ghidra.program.model.data.Array array) return List.of(array.getDataType());
        if (type instanceof ghidra.program.model.data.BitFieldDataType bitField) return List.of(bitField.getBaseDataType());
        if (type instanceof ghidra.program.model.data.TypeDef alias) return List.of(alias.getDataType());
        if (type instanceof ghidra.program.model.data.FunctionDefinition function) {
            List<DataType> children = new ArrayList<>();
            children.add(function.getReturnType());
            for (ghidra.program.model.data.ParameterDefinition argument : function.getArguments())
                children.add(argument.getDataType());
            return children;
        }
        if (type instanceof ghidra.program.model.data.Composite composite) {
            List<DataType> children = new ArrayList<>();
            for (ghidra.program.model.data.DataTypeComponent component : composite.getComponents())
                children.add(component.getDataType());
            return children;
        }
        return List.of();
    }

    /**
     * Stack for the thread that runs Ghidra's C parser. C.jj Pointer() is
     * right-recursive, one frame per star, and parse() holds its nested
     * transaction across that walk. The longest admitted text is 8192 UTF-16
     * units of one pointer chain. That chain completes on an 8 MiB main-thread
     * stack (Ghidra 12.2, arm64 macOS) and exhausts HotSpot's 1 MiB default
     * thread stack (Linux, including WSL2) before the iterative post-parse
     * walk can refuse it. 16 MiB is twice the stack that completed the maximum
     * chain, so a fatter frame still reaches that walk. Thread's stackSize is
     * a suggestion; a JVM that ignores it can still overflow, and that
     * overflow is the same depth refusal.
     */
    private static final long C_PARSE_STACK_BYTES = 16L * 1024 * 1024;

    /**
     * Parse caller C on C_PARSE_STACK_BYTES. Joined before return:
     * this worker is the only thread in the parser and its nested transaction.
     * The handler frame is entered before parse, so the parser's finally,
     * which ends that nested transaction, runs on the way out of a stack
     * overflow. The caller's transaction then rolls the edit back. The
     * overflow is the depth ceiling: admitted text recurses through the
     * declarator chain that ceiling exists for, and the iterative walk in
     * requireBoundedTypeDepth remains the authority when parse returns.
     */
    private void parseCallerCText(CParser parser, String source, String field)
            throws ghidra.app.util.cparser.C.ParseException, ghidra.app.util.cparser.C.TokenMgrError {
        Throwable[] thrown = new Throwable[1];
        Thread worker = new Thread(null, () -> {
            try {
                parser.parse(source);
            }
            catch (Throwable failure) {
                thrown[0] = failure;
            }
        }, "rea-ghidra-c-parse", C_PARSE_STACK_BYTES);
        worker.setDaemon(true);
        worker.start();
        // The parser cannot be cancelled. Join even if it has already exited:
        // join is the happens-before edge for the worker's failure, and the
        // Program stays exclusive to this worker until it leaves the nested
        // transaction.
        boolean interrupted = false;
        while (true) {
            try {
                worker.join();
                break;
            }
            catch (InterruptedException ignored) {
                interrupted = true;
            }
        }
        if (interrupted) Thread.currentThread().interrupt();
        Throwable failure = thrown[0];
        if (failure == null) return;
        if (failure instanceof StackOverflowError)
            throw new RequestFailure("type_depth_limit", field + " exhausted Ghidra's C parser stack; shorten declarator chains. " +
                "No definitions were committed; unchanged text and limits can reproduce this refusal");
        if (failure instanceof ghidra.app.util.cparser.C.ParseException parseException) throw parseException;
        if (failure instanceof ghidra.app.util.cparser.C.TokenMgrError tokenError) throw tokenError;
        if (failure instanceof RuntimeException runtime) throw runtime;
        if (failure instanceof Error error) throw error;
        throw new IllegalStateException("Ghidra C parser failed", failure);
    }

    /** The caller's per-call bound, or its default; the contract owns the range. */
    private static int callerBound(JsonObject params, String name, int minimum, int defaultValue, int maximum) {
        if (!params.has(name)) return defaultValue;
        int bound = requireInteger(params, name);
        if (bound < minimum || bound > maximum)
            throw new RequestFailure("invalid_request", name + " must be from " + minimum + " to " + maximum);
        return bound;
    }

    private static int callerCTextBound(JsonObject params, String name, int defaultValue, int maximum) {
        return callerBound(params, name, MIN_C_TEXT_UTF16, defaultValue, maximum);
    }

    private static int callerParenthesisBound(JsonObject params) {
        if (!params.has("parenthesis_max_depth")) return DEFAULT_C_PARENTHESIS_DEPTH;
        int bound = requireInteger(params, "parenthesis_max_depth");
        if (bound < MIN_C_PARENTHESIS_DEPTH || bound > MAX_C_PARENTHESIS_DEPTH)
            throw new RequestFailure("invalid_request", "parenthesis_max_depth must be from 1 to 12");
        return bound;
    }

    /**
     * Parse caller C text against the type database. Even with storeDataType
     * false, Ghidra's parser writes the database: a definition whose name
     * matches an existing empty composite fills that type in place, in the
     * parser's own nested transaction. The caller's open transaction is
     * therefore the only rollback for a refused or failed edit.
     */
    private ParsedCallerC parseCallerC(
            String text, String field, boolean declarations, String code, int maximum, int maxParenthesisDepth) {
        if (currentProgram.getCurrentTransactionInfo() == null)
            throw new IllegalStateException("Caller C must be parsed inside the edit's transaction");
        validateAnnotationText(text, field);
        if (text.length() > maximum)
            throw new RequestFailure(declarations ? "declarations_length_limit" : "signature_length_limit",
                field + " has " + text.length() + " UTF-16 code units; unchanged limits reproduce this refusal");
        AdmittedCallerC admitted = admitCallerC(text, field, declarations, code, maxParenthesisDepth);
        DataTypeManager types = currentProgram.getDataTypeManager();
        CParser parser = new CParser(types, false, new DataTypeManager[] { types });
        try {
            // The parser needs a terminated prototype, and its // skip token
            // requires a line break. Nothing precedes the caller's text, so the
            // parser's positions name the caller's own lines. A line comment at
            // the end gets a newline first, so a semicolon added for an
            // unterminated prototype is not swallowed.
            String source = admitted.endsInLineComment() ? text + "\n" : text;
            parseCallerCText(parser, declarations || admitted.terminated() ? source : source + ";", field);
        }
        catch (ghidra.app.util.cparser.C.ParseException | ghidra.app.util.cparser.C.TokenMgrError rejected) {
            throw new RequestFailure(code, "Ghidra's C parser rejected " + field + ": " + cParserReason(rejected.getMessage()));
        }
        if (!parser.didParseSucceed())
            throw new RequestFailure(code, "Ghidra's C parser rejected " + field + ": " + cParserReason(parser.getParseMessages()));
        // The parser records what it could not apply, such as a repeated
        // enumerator it drops, and still reports success.
        String diagnostics = cParserDiagnostics(parser.getParseMessages());
        if (!diagnostics.isEmpty())
            throw new RequestFailure(code, "Ghidra's C parser reported " + field + ": " + diagnostics +
                "; it would not apply the text as written, so nothing was changed");
        // Before anything walks the parsed types recursively (naming, comparing, storing).
        for (Map<String, DataType> parsedTypes : List.of(
                parser.getComposites(), parser.getEnums(), parser.getTypes(), parser.getFunctions()))
            for (Map.Entry<String, DataType> parsedType : parsedTypes.entrySet())
                requireBoundedTypeDepth(parsedType.getValue(), parsedType.getKey(), field);
        return new ParsedCallerC(parser, admitted.droppedQualifiers(), admitted.soleParameterIdentifiers());
    }

    /**
     * The parser picks one type for a name. When the database holds another,
     * different type under the same name, the caller cannot select between them.
     */
    private void requireUnambiguousType(DataType type) {
        DataType named = type;
        while (named instanceof ghidra.program.model.data.Pointer || named instanceof ghidra.program.model.data.Array)
            named = named instanceof ghidra.program.model.data.Pointer pointer
                ? pointer.getDataType() : ((ghidra.program.model.data.Array) named).getDataType();
        if (named == null || named instanceof ghidra.program.model.data.BuiltInDataType) return;
        List<DataType> sameName = new ArrayList<>();
        currentProgram.getDataTypeManager().findDataTypes(named.getName(), sameName);
        Set<String> candidates = new TreeSet<>();
        for (DataType other : sameName)
            if (!other.getPathName().equals(named.getPathName()) && !other.isEquivalent(named))
                candidates.add(other.getPathName());
        if (candidates.isEmpty()) return;
        candidates.add(named.getPathName());
        throw new RequestFailure("ambiguous_data_type", "The type name " + named.getName() +
            " names different types in the database: " + String.join(", ", candidates));
    }


    /** Keep the location and offending token; drop the generated expected-token list. */
    /**
     * Ghidra's own diagnostic lines. Without a header file the parser has no
     * position to give; it names the nearest type when it has one.
     */
    private static String cParserDiagnostics(String messages) {
        if (messages == null) return "";
        List<String> lines = new ArrayList<>();
        for (String line : messages.split("\\R")) {
            String stripped = line.strip();
            if (stripped.isEmpty() || stripped.startsWith("In file ") ||
                    stripped.equals("Near datatype: undefined") || stripped.equals("Near datatype: - none -")) continue;
            lines.add(stripped);
        }
        return lines.isEmpty() ? "" : cParserReason(String.join("; ", lines));
    }

    private static String cParserReason(String message) {
        if (message == null || message.isBlank()) return "no reason reported";
        int expected = message.indexOf("Was expecting");
        String reason = Pattern.compile("\\s+").matcher(expected < 0 ? message : message.substring(0, expected)).replaceAll(" ").strip();
        return reason;
    }

    /** A parsed prototype and the qualifiers in its text that Ghidra does not record. */
    private record SignatureEdit(FunctionDefinitionDataType prototype, JsonArray droppedQualifiers) {}

    private SignatureEdit parseFunctionSignature(Function function, String text, int maximum, int maxParenthesisDepth) {
        String code = "invalid_function_signature";
        String entry = canonicalAddress(function.getEntryPoint());
        // Ghidra redirects a thunk's prototype to the thunked function, which may be external.
        if (function.isThunk())
            throw new RequestFailure(code, "Function at " + entry + " is a thunk; its prototype belongs to the function it forwards to");
        ParsedCallerC parsed = parseCallerC(text, "signature", false, code, maximum, maxParenthesisDepth);
        CParser parser = parsed.parser();
        // The parser invents an empty composite or enum for an undefined tag, and a
        // prototype defines no types, so every type it reports was invented.
        Set<String> undefined = new TreeSet<>(parser.getComposites().keySet());
        undefined.addAll(parser.getEnums().keySet());
        undefined.addAll(parser.getTypes().keySet());
        if (!undefined.isEmpty())
            throw new RequestFailure("unknown_data_type", "signature uses types the database does not define: " +
                String.join(", ", undefined));
        Map<String, DataType> functions = parser.getFunctions();
        if (functions.size() != 1 ||
            !(functions.values().iterator().next() instanceof FunctionDefinitionDataType prototype))
            throw new RequestFailure(code, "signature must be one C function prototype without function-pointer parameters; found " +
                functions.size() + " function declarators");
        requireCallerParameters(prototype, parsed.soleParameterIdentifiers(), "signature", code);
        for (ParameterDefinition parameter : prototype.getArguments()) {
            // Parenthesized scalar declarators can become invented function
            // pointers without diagnostics. Direct function-pointer parameters
            // are not in this profile; require an existing typedef instead.
            if (pointedFunction(parameter.getDataType()) != null)
                throw new RequestFailure(code, "signature parameter " + parameter.getName() +
                    " parsed as a function pointer; use an existing typedef and avoid parenthesized scalar declarators");
            requireUnambiguousType(parameter.getDataType());
        }
        requireUnambiguousType(prototype.getReturnType());
        return new SignatureEdit(prototype, parsed.droppedQualifiers());
    }

    private void applyFunctionSignature(Function function, FunctionDefinitionDataType prototype) throws Exception {
        String code = "invalid_function_signature";
        String entry = canonicalAddress(function.getEntryPoint());
        // Ghidra assigns the locked parameter storage with the compiler specification's
        // default convention when the function has none. Recording that convention keeps
        // the decompiler from reporting locked storage under an unknown convention.
        if (function.getCallingConvention() == null && prototype.hasUnknownCallingConventionName())
            prototype.setCallingConvention(currentProgram.getCompilerSpec().getDefaultCallingConvention().getName());
        // The prototype's own name is never applied; the name field owns renames.
        ApplyFunctionSignatureCmd command = new ApplyFunctionSignatureCmd(
            function.getEntryPoint(), prototype, SourceType.USER_DEFINED, false, false,
            DataTypeConflictHandler.DEFAULT_HANDLER, FunctionRenameOption.NO_CHANGE);
        if (!command.applyTo(currentProgram, monitor))
            throw new RequestFailure(code, "Ghidra refused the signature at " + entry + ": " +
                (command.getStatusMsg() == null ? "no reason reported" : command.getStatusMsg()));
        FunctionSignature applied = function.getSignature(true);
        ParameterDefinition[] requested = prototype.getArguments();
        ParameterDefinition[] observed = applied.getArguments();
        boolean matches = function.getSignatureSource() == SourceType.USER_DEFINED &&
            applied.getReturnType().isEquivalent(prototype.getReturnType()) &&
            applied.hasVarArgs() == prototype.hasVarArgs() &&
            (!prototype.hasNoReturn() || function.hasNoReturn()) &&
            observed.length == requested.length &&
            (prototype.hasUnknownCallingConventionName() ||
                prototype.getCallingConventionName().equals(function.getCallingConventionName()));
        for (int index = 0; matches && index < requested.length; index++) {
            String name = requested[index].getName();
            matches = observed[index].getDataType().isEquivalent(requested[index].getDataType()) &&
                (name == null || name.isEmpty() || name.equals(observed[index].getName()));
        }
        // Ghidra settles array parameters, renames parameters that collide with
        // other symbols and ignores conventions the compiler specification lacks.
        if (!matches)
            throw new RequestFailure(code, "Ghidra applied a different prototype at " + entry + " than requested: " +
                applied.getPrototypeString(false) + "; requested " + prototype.getPrototypeString(false));
    }

    /**
     * Ghidra keeps typedefs, enum tags and struct or union tags in separate
     * maps and stores one type per name. A typedef of its own struct or enum
     * (`typedef struct s { ... } s`) is that tag, recorded once. Overlapping
     * names stay one stored type only when the definitions are equivalent;
     * any other overlap is refused so the call stores every definition or none.
     */
    private static Map<String, DataType> mergeCallerTypeMaps(
            Map<String, DataType> typedefs,
            Map<String, DataType> enumerations,
            Map<String, DataType> composites) {
        Map<String, DataType> defined = new TreeMap<>();
        Set<String> collisions = new TreeSet<>();
        absorbCallerTypes(defined, collisions, typedefs);
        absorbCallerTypes(defined, collisions, enumerations);
        absorbCallerTypes(defined, collisions, composites);
        if (!collisions.isEmpty())
            throw new RequestFailure("conflicting_type_definitions",
                "declarations define different types under one name: " + String.join(", ", collisions) +
                "; nothing was changed");
        return defined;
    }

    private static void absorbCallerTypes(
            Map<String, DataType> defined, Set<String> collisions, Map<String, DataType> incoming) {
        for (Map.Entry<String, DataType> entry : incoming.entrySet()) {
            String name = entry.getKey();
            DataType type = entry.getValue();
            DataType existing = defined.get(name);
            if (existing == null) {
                defined.put(name, type);
                continue;
            }
            if (!sameCallerType(existing, type)) {
                collisions.add(name);
                continue;
            }
            // The tag is the type a matching typedef names.
            if (callerTag(type) && !callerTag(existing)) defined.put(name, type);
        }
    }

    private static boolean sameCallerType(DataType left, DataType right) {
        return left == right || left.isEquivalent(right) || right.isEquivalent(left);
    }

    private static boolean callerTag(DataType type) {
        return type instanceof ghidra.program.model.data.Composite ||
            type instanceof ghidra.program.model.data.Enum;
    }

    /**
     * Composites with no defined components, keyed by identity to the length
     * they had before parsing. Ghidra's parser fills such a composite in place
     * when storeDataType is false, and that object is the definition it returns.
     */
    private Map<DataType, Integer> emptyCompositeLengths() {
        Map<DataType, Integer> lengths = new IdentityHashMap<>();
        Iterator<DataType> all = currentProgram.getDataTypeManager().getAllDataTypes();
        while (all.hasNext()) {
            DataType type = all.next();
            if (type instanceof ghidra.program.model.data.Composite composite &&
                    composite.getNumDefinedComponents() == 0)
                lengths.put(type, composite.getLength());
        }
        return lengths;
    }

    /** A filled empty composite is a replacement of a database type, so the call stores nothing. */
    private void requireUnfilledComposites(Map<DataType, Integer> before) {
        DataTypeManager types = currentProgram.getDataTypeManager();
        Set<String> replaced = new TreeSet<>();
        for (Map.Entry<DataType, Integer> entry : before.entrySet()) {
            DataType type = entry.getKey();
            if (!(type instanceof ghidra.program.model.data.Composite composite) || !types.contains(type)) {
                replaced.add(type.getPathName());
                continue;
            }
            if (composite.getNumDefinedComponents() != 0 || composite.getLength() != entry.getValue())
                replaced.add(composite.getPathName());
        }
        if (replaced.isEmpty()) return;
        throw new RequestFailure("data_type_conflict",
            "Parsing would replace an empty type already in the database: " + String.join(", ", replaced) +
            "; nothing was changed");
    }

    private JsonObject defineNativeDataTypes(JsonObject params) throws Exception {
        if (!Set.of("declarations", "declarations_max_utf16").containsAll(params.keySet()) || !params.has("declarations"))
            throw new RequestFailure("invalid_request", "Bridge request fields are invalid");
        String code = "invalid_type_declarations";
        String declarations = requireText(params, "declarations");
        int lengthBound = callerCTextBound(
            params, "declarations_max_utf16", DEFAULT_TYPE_DECLARATIONS_UTF16, MAX_TYPE_DECLARATIONS_UTF16);
        // Ghidra's parser writes the database (see parseCallerC), so parsing,
        // validation and storage share one rollback: a refusal changes nothing.
        int transaction = currentProgram.startTransaction("REA data type definitions");
        boolean commit = false;
        try {
            // An empty composite is filled in place by the parser. Remember those
            // shapes so a fill is not later mistaken for an unchanged definition.
            Map<DataType, Integer> emptyComposites = emptyCompositeLengths();
            ParsedCallerC parsedDeclarations =
                parseCallerC(declarations, "declarations", true, code, lengthBound, MAX_C_PARENTHESIS_DEPTH);
            requireUnfilledComposites(emptyComposites);
            CParser parser = parsedDeclarations.parser();
            Map<String, DataType> defined = mergeCallerTypeMaps(
                parser.getTypes(), parser.getEnums(), parser.getComposites());
            if (defined.isEmpty())
                throw new RequestFailure(code, "declarations define no struct, union, enum or typedef");
            Map<String, FunctionDefinitionDataType> functionTypes = callerFunctionTypes(
                defined, parser, parsedDeclarations.soleParameterIdentifiers(), code);
            DataTypeManager types = currentProgram.getDataTypeManager();
            Set<DataType> parsed = java.util.Collections.newSetFromMap(new IdentityHashMap<>());
            parsed.addAll(defined.values());
            parsed.addAll(functionTypes.values());
            List<String> conflicts = new ArrayList<>();
            Set<String> existing = new HashSet<>();
            for (Map.Entry<String, DataType> entry : defined.entrySet()) {
                monitor.checkCancelled();
                String name = entry.getKey();
                DataType type = entry.getValue();
                // Ghidra's parser invents an empty type for a struct, union or enum
                // tag that neither the text nor the database defines, and reports nothing.
                if (type instanceof ghidra.program.model.data.Enum enumeration && enumeration.getCount() == 0)
                    throw new RequestFailure(code, "declarations leave enum " + name + " without members; define every enum they use");
                if (type instanceof ghidra.program.model.data.Composite composite) {
                    if (composite.getNumComponents() == 0)
                        throw new RequestFailure(code, "declarations leave " + name + " without members; define every struct or union they use");
                    Set<String> members = new HashSet<>();
                    for (ghidra.program.model.data.DataTypeComponent component : composite.getComponents())
                        if (component.getFieldName() != null && !members.add(component.getFieldName()))
                            throw new RequestFailure(code, name + " repeats member name " + component.getFieldName());
                }
                requireStoredDependencies(name, type, parsed, types,
                    java.util.Collections.newSetFromMap(new IdentityHashMap<>()));
                String path = CALLER_DEFINED_TYPES.getPath() + "/" + name;
                List<DataType> sameName = new ArrayList<>();
                types.findDataTypes(name, sameName);
                for (DataType other : sameName) {
                    if (other.getPathName().equals(path)) existing.add(name);
                    else conflicts.add(name + " (existing " + other.getPathName() + ")");
                }
            }
            for (Map.Entry<String, FunctionDefinitionDataType> entry : functionTypes.entrySet()) {
                List<DataType> sameName = new ArrayList<>();
                types.findDataTypes(entry.getKey(), sameName);
                for (DataType other : sameName)
                    if (!other.getPathName().equals(CALLER_DEFINED_TYPES.getPath() + "/" + entry.getKey()))
                        conflicts.add(entry.getKey() + " (existing " + other.getPathName() + ")");
            }
            if (!conflicts.isEmpty())
                throw new RequestFailure("data_type_conflict", "The database already holds types with these names: " + String.join(", ", conflicts));
            for (DataType type : defined.values()) type.setCategoryPath(CALLER_DEFINED_TYPES);
            // Function types first, so the members and typedefs that point to them resolve to the stored ones.
            for (Map.Entry<String, FunctionDefinitionDataType> entry : functionTypes.entrySet()) {
                monitor.checkCancelled();
                String path = CALLER_DEFINED_TYPES.getPath() + "/" + entry.getKey();
                DataType stored = types.addDataType(entry.getValue(), DataTypeConflictHandler.DEFAULT_HANDLER);
                if (!stored.getPathName().equals(path))
                    throw new RequestFailure("data_type_conflict", "The function-pointer type " + entry.getKey() +
                        " is already defined differently as " + path + "; its member or typedef changed its prototype");
            }
            JsonArray rows = new JsonArray();
            for (Map.Entry<String, DataType> entry : defined.entrySet()) {
                monitor.checkCancelled();
                String name = entry.getKey();
                String path = CALLER_DEFINED_TYPES.getPath() + "/" + name;
                DataType stored = types.addDataType(entry.getValue(), DataTypeConflictHandler.DEFAULT_HANDLER);
                // The default handler keeps a differing existing type and stores the new one under a conflict name.
                if (!stored.getPathName().equals(path))
                    throw new RequestFailure("data_type_conflict", name + " is already defined differently as " + path);
                DataType readback = types.getDataType(path);
                if (readback == null || !readback.isEquivalent(entry.getValue()))
                    throw new RequestFailure("data_type_readback_mismatch", "Data type readback differs for " + path);
                JsonObject row = new JsonObject();
                row.addProperty("id", path);
                row.addProperty("name", name);
                row.addProperty("kind", dataTypeKind(readback));
                row.add("size_bytes", readback.getLength() < 0 ? JsonNull.INSTANCE : GSON.toJsonTree(readback.getLength()));
                row.addProperty("status", existing.contains(name) ? "unchanged" : "defined");
                rows.add(row);
            }
            JsonObject result = new JsonObject();
            result.add("types", rows);
            if (!parsedDeclarations.droppedQualifiers().isEmpty())
                result.add("dropped_qualifiers", parsedDeclarations.droppedQualifiers());
            JsonObject effects = new JsonObject();
            effects.addProperty("scope", "session-analysis-database");
            effects.addProperty("source_bytes_modified", false);
            effects.addProperty("persists_after_close", false);
            result.add("effects", effects);
            monitor.checkCancelled();
            commit = true;
            return result;
        }
        catch (ghidra.util.exception.DuplicateNameException | IllegalArgumentException exception) {
            throw new RequestFailure(code, "Ghidra refused the declarations: " + safeMessage(exception));
        }
        finally {
            currentProgram.endTransaction(transaction, commit);
            invalidateAnalysisCaches();
        }
    }

    /**
     * The function types of the function-pointer members and typedefs the
     * declarations define, each under a name derived from its declarator:
     * owner.member for a member, typedef.target for a typedef. Ghidra's parser
     * names them by a per-parse counter, which would collide across calls and
     * break idempotency. A K&R identifier list or an unknown parameter type
     * leaves Ghidra's undefined placeholder as the parameter type; refuse it.
     */
    private static Map<String, FunctionDefinitionDataType> callerFunctionTypes(
            Map<String, DataType> defined, CParser parser, Set<String> soleParameterIdentifiers, String code) {
        Map<String, FunctionDefinitionDataType> named = new TreeMap<>();
        Set<DataType> reached = java.util.Collections.newSetFromMap(new IdentityHashMap<>());
        for (Map.Entry<String, DataType> entry : defined.entrySet()) {
            DataType type = entry.getValue();
            if (type instanceof ghidra.program.model.data.Composite composite) {
                for (ghidra.program.model.data.DataTypeComponent component : composite.getComponents()) {
                    DataType member = component.getDataType();
                    FunctionDefinitionDataType function = pointedFunction(member);
                    if (function == null) continue;
                    nameCallerFunction(named, reached, entry.getKey() + "." + component.getFieldName(), function,
                        soleParameterIdentifiers, code);
                    DataType renamed = withCurrentArrayNames(member);
                    if (renamed != member) composite.dataTypeReplaced(member, renamed);
                }
            } else if (type instanceof ghidra.program.model.data.TypeDef alias) {
                DataType target = alias.getDataType();
                FunctionDefinitionDataType function = pointedFunction(target);
                if (function == null) continue;
                nameCallerFunction(named, reached, entry.getKey() + ".target", function, soleParameterIdentifiers, code);
                DataType renamed = withCurrentArrayNames(target);
                if (renamed != target) alias.dataTypeReplaced(target, renamed);
            }
        }
        for (Map.Entry<String, DataType> entry : parser.getFunctions().entrySet())
            if (!reached.contains(entry.getValue()))
                throw new RequestFailure(code, "declarations declare the function " + entry.getKey() +
                    "; define functions with annotate_native_function, and function pointers as members or typedefs");
        return named;
    }

    /**
     * An array keeps the element name it was built with, so after its function
     * type is renamed it would be stored under the parser's counter name (and
     * Ghidra 12.2 then fails resolving it). Rebuild each array level around the
     * renamed element; a pointer derives its name from its target and needs none.
     */
    private static DataType withCurrentArrayNames(DataType type) {
        if (!(type instanceof ghidra.program.model.data.Array array)) return type;
        return new ghidra.program.model.data.ArrayDataType(withCurrentArrayNames(array.getDataType()),
            array.getNumElements(), array.getElementLength(), array.getDataTypeManager());
    }

    /**
     * The parameter list of a prototype the caller wrote, a signature or a
     * function-pointer member or typedef. Ghidra's parser keeps a repeated
     * parameter name, and leaves its undefined placeholder as the type of a
     * K&R identifier or an unknown type name, without a diagnostic.
     */
    private static void requireCallerParameters(ghidra.program.model.data.FunctionDefinition prototype,
            Set<String> soleParameterIdentifiers, String subject, String code) {
        Set<String> names = new HashSet<>();
        for (ghidra.program.model.data.ParameterDefinition parameter : prototype.getArguments()) {
            String name = parameter.getName();
            if (name != null && !name.isEmpty() && !names.add(name))
                throw new RequestFailure(code, subject + " repeats parameter name " + name);
            // An explicit undefined x keeps both tokens; a bare name that is not a type becomes undefined.
            if (parameter.getDataType() == DataType.DEFAULT && name != null && soleParameterIdentifiers.contains(name))
                throw new RequestFailure(code, subject + " names parameter " + name + " without a type (a K&R " +
                    "identifier list or an undeclared type name), which Ghidra stores as undefined; write each parameter's type");
        }
    }

    /** The function type a pointer, or an array of pointers, refers to; null for any other type. */
    private static FunctionDefinitionDataType pointedFunction(DataType type) {
        boolean pointer = false;
        while (type instanceof ghidra.program.model.data.Pointer || type instanceof ghidra.program.model.data.Array) {
            if (type instanceof ghidra.program.model.data.Pointer reference) {
                pointer = true;
                type = reference.getDataType();
            } else type = ((ghidra.program.model.data.Array) type).getDataType();
        }
        return pointer && type instanceof FunctionDefinitionDataType function ? function : null;
    }

    private static void nameCallerFunction(Map<String, FunctionDefinitionDataType> named, Set<DataType> reached,
            String name, FunctionDefinitionDataType function, Set<String> soleParameterIdentifiers, String code) {
        if (!reached.add(function)) return;
        if (named.containsKey(name))
            throw new RequestFailure(code, "declarations name two function-pointer types " + name +
                "; rename the member or typedef");
        requireCallerParameters(function, soleParameterIdentifiers, "the function pointer " + name, code);
        try {
            function.setNameAndCategory(CALLER_DEFINED_TYPES, name);
        }
        catch (ghidra.util.InvalidNameException exception) {
            throw new RequestFailure(code, "Ghidra refused the function-pointer type name " + name + ": " + safeMessage(exception));
        }
        named.put(name, function);
    }

    /** Every named type a definition reaches must be defined here or already stored. */
    private void requireStoredDependencies(
            String owner, DataType root, Set<DataType> parsed, DataTypeManager types, Set<DataType> visited) {
        // A worklist, not recursion: caller text sets how deep pointer, array and member chains go.
        // ArrayDeque admits no null, and a generic pointer has no pointed-to type.
        ArrayDeque<DataType> pending = new ArrayDeque<>();
        pending.push(root);
        while (!pending.isEmpty()) {
            DataType type = pending.pop();
            if (!visited.add(type)) continue;
            // Pointer, array and bit-field types are built-in classes; look through them first.
            if (type instanceof ghidra.program.model.data.Pointer || type instanceof ghidra.program.model.data.Array ||
                    type instanceof ghidra.program.model.data.BitFieldDataType) {
                for (DataType child : cTypeChildren(type)) if (child != null) pending.push(child);
                continue;
            }
            if (type instanceof ghidra.program.model.data.BuiltInDataType) continue;
            if (!parsed.contains(type)) {
                if (types.contains(type)) {
                    requireUnambiguousType(type);
                    continue;
                }
                throw new RequestFailure("invalid_type_declarations", owner +
                    " embeds an unnamed or undeclared type (" + type.getName() + "); declare it by name in the same declarations");
            }
            if (type instanceof ghidra.program.model.data.TypeDef || type instanceof ghidra.program.model.data.Composite ||
                    type instanceof ghidra.program.model.data.FunctionDefinition)
                for (DataType child : cTypeChildren(type)) if (child != null) pending.push(child);
        }
    }

    private String symbolLeafName(Symbol symbol, String requested) throws ghidra.util.exception.InvalidInputException {
        // Fully qualified readback must be usable as an idempotent rename input.
        if (requested.equals(symbol.getName(true))) return symbol.getName();
        String namespace = symbol.getParentNamespace().isGlobal()
            ? "" : symbol.getParentNamespace().getName(true);
        String prefix = namespace + "::";
        if (!namespace.isEmpty() && requested.startsWith(prefix)) {
            String leaf = requested.substring(prefix.length());
            if (!leaf.isEmpty()) return leaf;
            throw new ghidra.util.exception.InvalidInputException(
                "Symbol name has an empty leaf within namespace " + namespace + " at " +
                canonicalAddress(symbol.getAddress()) + ": " + requested);
        }
        return requested;
    }

    private static String requireText(JsonObject params, String field) {
        JsonElement value = params.get(field);
        if (value == null || !value.isJsonPrimitive() || !value.getAsJsonPrimitive().isString())
            throw new RequestFailure("invalid_request", "Annotation " + field + " must be text");
        return value.getAsString();
    }

    private static void validateAnnotationText(String text, String field) {
        for (int index = 0; index < text.length(); index++) {
            char character = text.charAt(index);
            if (character == 0)
                throw new RequestFailure("invalid_request", "Annotation " + field + " contains NUL at UTF-16 index " + index + "; Ghidra's decompiler cannot marshal NUL text");
            if (Character.isHighSurrogate(character) && index + 1 < text.length() &&
                Character.isLowSurrogate(text.charAt(index + 1))) {
                index++;
                continue;
            }
            if (Character.isSurrogate(character))
                throw new RequestFailure("invalid_request", "Annotation " + field + " contains an unpaired Unicode surrogate at UTF-16 index " + index + "; Ghidra cannot preserve it as annotation text");
        }
    }

    private JsonObject analyzeFunction(JsonObject params) throws Exception {
        return analyzeFunctionObservation(params).dossier();
    }

    private FunctionAnalysisObservation analyzeFunctionObservation(JsonObject params) throws Exception {
        requireKeys(params, Set.of("procedure"));
        Function function = resolveProcedure(requireString(params, "procedure"));
        InstructionScan scan = scanInstructions(function, Integer.MAX_VALUE);
        DecompileResults decompilation = decompile(function);
        String pseudocode = decompiledText(decompilation);
        if (pseudocode == null) {
            pseudocode = "";
        }
        List<Reference> incomingReferences = collectReferences(function, "incoming")
            .stream()
            .filter(reference -> !function.getBody().contains(reference.getFromAddress()))
            .toList();
        List<Reference> outgoingReferences = collectReferences(function, "outgoing");
        JsonArray incoming = referenceEdges(incomingReferences);
        JsonArray outgoing = referenceEdges(outgoingReferences);
        JsonArray comments = comments(scan.instructions);
        JsonArray callers = procedureIdentities(function.getCallingFunctions(monitor));
        JsonArray callees = procedureIdentities(function.getCalledFunctions(monitor));
        JsonArray referencedStrings = referencedStrings(outgoingReferences);
        JsonArray referencedNames = referencedNames(outgoingReferences);
        JsonArray blocks = basicBlockValues(function);
        JsonArray assembly = GSON.toJsonTree(renderAssemblyLines(scan.instructions))
            .getAsJsonArray();

        JsonObject procedure = procedureIdentity(function);
        procedure.addProperty("signature", function.getPrototypeString(false, true));
        procedure.add("locals", functionLocals(function));
        JsonObject result = new JsonObject();
        result.add("procedure", procedure);
        result.addProperty("pseudocode", pseudocode);
        result.add("assembly", assembly);
        result.add("comments", comments);
        result.add("callers", callers);
        result.add("callees", callees);
        result.add("incoming_references", incoming);
        result.add("outgoing_references", outgoing);
        result.add("referenced_strings", referencedStrings);
        result.add("referenced_names", referencedNames);
        result.add("basic_blocks", blocks);
        result.add(
            "native_api",
            nativeApiBoundary(function, decompilation)
        );
        result.add("native_value_flow", nativeValueFlow(function, decompilation));
        JsonArray limitations = new JsonArray();
        limitations.add(
            "Unresolved computed or indirect flows without target addresses are not represented as reference edges."
        );
        limitations.add(
            "Thunk and external classifications are Ghidra FunctionManager observations; they do not resolve targetless calls."
        );
        limitations.add(
            "Pseudocode and assembly are Ghidra-specific representations, not original source or Hopper-equivalent text."
        );
        limitations.add(
            "Synthetic Ghidra entry-point references without actionable memory sources are omitted."
        );
        List<String> boundaryLimitations = new ArrayList<>(noReturnCallLimitations(scan.instructions));
        boundaryLimitations.addAll(swiftErrorCalls.limitations(function));
        boundaryLimitations.addAll(runtimeCalls.limitations(function));
        for (String limitation : boundaryLimitations) {
            limitations.add(limitation);
        }
        if (decompilation != null && decompilation.getErrorMessage() != null &&
            !decompilation.getErrorMessage().isBlank()) {
            limitations.add("Ghidra decompiler diagnostic: " + decompilation.getErrorMessage());
        }
        result.add("limitations", limitations);
        return new FunctionAnalysisObservation(result, boundaryLimitations);
    }

    private JsonObject nativeValueFlow(Function function, DecompileResults decompilation) throws Exception {
        HighFunction highFunction =
            decompilation == null ? null : decompilation.getHighFunction();
        if (highFunction == null) {
            JsonObject unavailable = new JsonObject();
            unavailable.addProperty("available", false);
            unavailable.addProperty(
                "reason",
                "Ghidra has no HighFunction p-code model for this procedure"
            );
            JsonArray limitations = new JsonArray();
            limitations.add(
                "No p-code operations or def-use relationships were recovered for this procedure."
            );
            unavailable.add("limitations", limitations);
            return unavailable;
        }

        List<PcodeOpAST> selected = new ArrayList<>();
        int omittedOperationsLowerBound = 0;
        Iterator<PcodeOpAST> operations = highFunction.getPcodeOps();
        while (operations.hasNext()) {
            monitor.checkCancelled();
            PcodeOpAST operation = operations.next();
            if (selected.size() >= MAX_HIGH_PCODE_OPS) {
                omittedOperationsLowerBound = 1;
                break;
            }
            selected.add(operation);
        }

        Map<PcodeOpAST, String> operationIds = new IdentityHashMap<>();
        for (PcodeOpAST operation : selected) {
            operationIds.put(operation, pcodeOperationId(operation));
        }
        JsonArray parameterUses = new JsonArray();
        JsonArray parameterValues = new JsonArray();
        FunctionPrototype prototype = highFunction.getFunctionPrototype();
        for (int ordinal = 0; ordinal < prototype.getNumParams(); ordinal++) {
            HighSymbol parameter = prototype.getParam(ordinal);
            if (parameter == null) continue;
            JsonObject value = new JsonObject();
            value.addProperty("ordinal", ordinal);
            value.addProperty("name", parameter.getName());
            value.addProperty("data_type", parameter.getDataType().getPathName());
            parameterValues.add(value);
        }
        JsonArray operationValues = new JsonArray();
        JsonArray defUse = new JsonArray();
        JsonArray effects = new JsonArray();
        int omittedInputs = 0;
        int omittedEdges = 0;
        for (PcodeOpAST operation : selected) {
            monitor.checkCancelled();
            String operationId = operationIds.get(operation);
            JsonObject value = new JsonObject();
            value.addProperty("id", operationId);
            value.addProperty(
                "address",
                canonicalAddress(operation.getSeqnum().getTarget())
            );
            value.addProperty("sequence", operation.getSeqnum().getTime());
            value.addProperty("opcode", operation.getMnemonic());
            value.addProperty("is_dead", operation.isDead());
            value.addProperty("block_membership", operation.getParent() == null ? "detached" : "member");
            JsonArray inputs = new JsonArray();
            int inputCount = operation.getNumInputs();
            int capturedInputs = Math.min(inputCount, MAX_HIGH_PCODE_INPUTS_PER_OP);
            for (int inputIndex = 0; inputIndex < capturedInputs; inputIndex += 1) {
                Varnode input = operation.getInput(inputIndex);
                inputs.add(varnodeValue(input));
                if (input instanceof VarnodeAST astInput) {
                    if (astInput.getHigh() instanceof HighParam parameter) {
                        if (parameterUses.size() >= MAX_HIGH_PCODE_DEF_USE_EDGES) omittedEdges++;
                        else {
                            JsonObject use = new JsonObject();
                            use.addProperty("ordinal", parameter.getSlot());
                            use.addProperty("use", operationId);
                            use.addProperty("input_index", inputIndex);
                            parameterUses.add(use);
                        }
                    }
                    PcodeOp definition = astInput.getDef();
                    if (definition instanceof PcodeOpAST astDefinition) {
                        String definitionId = operationIds.get(astDefinition);
                        if (definitionId == null || defUse.size() >= MAX_HIGH_PCODE_DEF_USE_EDGES) {
                            omittedEdges += 1;
                        } else {
                            JsonObject edge = new JsonObject();
                            edge.addProperty("definition", definitionId);
                            edge.addProperty("use", operationId);
                            edge.addProperty("input_index", inputIndex);
                            defUse.add(edge);
                        }
                    }
                }
            }
            omittedInputs += inputCount - capturedInputs;
            value.add("inputs", inputs);
            Varnode output = operation.getOutput();
            value.add("output", output == null ? JsonNull.INSTANCE : varnodeValue(output));
            operationValues.add(value);
            addPcodeEffect(effects, operation, operationId);
        }

        JsonObject result = new JsonObject();
        result.addProperty("available", true);
        result.addProperty("provenance", "ghidra-high-pcode");
        result.add("control_flow_uncertainties", swiftErrorCalls.controlFlowUncertainties(function));
        result.add("operations", operationValues);
        result.add("def_use", defUse);
        result.add("parameters", parameterValues);
        result.add("parameter_uses", parameterUses);
        result.add("effects", effects);
        boolean truncated = omittedOperationsLowerBound > 0 ||
            omittedInputs > 0 || omittedEdges > 0;
        result.addProperty("truncated", truncated);
        result.addProperty(
            "omitted_operations_lower_bound",
            omittedOperationsLowerBound
        );
        result.addProperty("known_omitted_inputs", omittedInputs);
        result.addProperty("known_omitted_edges", omittedEdges);
        JsonArray limitations = new JsonArray();
        limitations.add(
            "High p-code is decompiler-derived, not original source or runtime behavior. is_dead preserves the Java AST flag; decoded block members can retain that flag, so block_membership separately reports actual syntax-tree membership."
        );
        limitations.add(
            "Def-use links do not cross function boundaries and may omit memory aliasing, call side effects, or unresolved indirect flow."
        );
        limitations.add(
            "Memory read/write effects include stack and temporary memory operations; they do not identify persistent state or business meaning."
        );
        limitations.add(
            "Operation, input, and def-use limits can truncate large functions; inspect truncation, omitted lower bounds, and known omitted counts before drawing conclusions."
        );
        limitations.add(
            "Known omitted-edge counts cover links omitted from retained operations; omitted operations may contain additional uncounted links."
        );
        result.add("limitations", limitations);
        return result;
    }

    private String pcodeOperationId(PcodeOpAST operation) {
        return canonicalAddress(operation.getSeqnum().getTarget()) + "#" +
            operation.getSeqnum().getTime();
    }

    private JsonObject varnodeValue(Varnode varnode) {
        JsonObject result = new JsonObject();
        String kind = varnode.isConstant()
            ? "constant"
            : varnode.isAddress()
                ? "address"
                : varnode.isRegister()
                    ? "register"
                    : varnode.isUnique() ? "unique" : "other";
        result.addProperty("kind", kind);
        result.addProperty("size_bytes", varnode.getSize());
        result.add(
            "location",
            varnode.isConstant()
                ? JsonNull.INSTANCE
                : GSON.toJsonTree(canonicalAddress(varnode.getAddress()))
        );
        result.add(
            "constant_hex",
            varnode.isConstant()
                ? GSON.toJsonTree(Long.toUnsignedString(varnode.getOffset(), 16))
                : JsonNull.INSTANCE
        );
        return result;
    }

    private void addPcodeEffect(
        JsonArray destination,
        PcodeOp operation,
        String operationId
    ) {
        String kind = null;
        Integer operandInput = null;
        Integer valueInput = null;
        switch (operation.getOpcode()) {
            case PcodeOp.LOAD -> {
                kind = "memory_read";
                operandInput = 1;
            }
            case PcodeOp.STORE -> {
                kind = "memory_write";
                operandInput = 1;
                valueInput = 2;
            }
            case PcodeOp.CBRANCH -> {
                kind = "conditional_branch";
                valueInput = 1;
            }
            case PcodeOp.BRANCHIND -> {
                kind = "indirect_branch";
                operandInput = 0;
            }
            case PcodeOp.CALL -> {
                kind = "direct_call";
                operandInput = 0;
            }
            case PcodeOp.CALLIND -> {
                kind = "indirect_call";
                operandInput = 0;
            }
            default -> { }
        }
        if (kind == null) return;
        JsonObject effect = new JsonObject();
        effect.addProperty("operation", operationId);
        effect.addProperty("kind", kind);
        effect.add(
            "operand_input",
            operandInput == null ? JsonNull.INSTANCE : GSON.toJsonTree(operandInput)
        );
        effect.add(
            "value_input",
            valueInput == null ? JsonNull.INSTANCE : GSON.toJsonTree(valueInput)
        );
        destination.add(effect);
    }

    private JsonElement addressName(JsonObject params) {
        requireKeys(params, Set.of("document", "address"));
        requireDocument(params);
        Address address = requireAddress(params, "address");
        Symbol symbol = currentProgram.getSymbolTable().getPrimarySymbol(address);
        return symbol == null ? JsonNull.INSTANCE : GSON.toJsonTree(symbol.getName(true));
    }

    // Analyst naming: a function entry renames the function, other addresses get a primary label.
    private boolean applyAddressName(Address address, String name) throws Exception {
        if (!currentProgram.getMemory().contains(address))
            throw new RequestFailure("invalid_request", "Address is not mapped: " + canonicalAddress(address));
        validateAnnotationText(name, "name");
        int transaction = currentProgram.startTransaction("REA+ address name");
        boolean commit = false;
        try {
            Function function = currentProgram.getFunctionManager().getFunctionAt(address);
            SymbolTable table = currentProgram.getSymbolTable();
            Symbol primary = function == null ? table.getPrimarySymbol(address) : function.getSymbol();
            Namespace namespace = primary == null
                ? currentProgram.getGlobalNamespace()
                : primary.getParentNamespace();
            String expected = primary == null ? name : symbolLeafName(primary, name);
            for (Symbol symbol : table.getLabelOrFunctionSymbols(expected, namespace)) {
                if (!address.equals(symbol.getAddress())) return false;
            }
            if (function != null) {
                function.setName(expected, SourceType.USER_DEFINED);
            } else {
                if (primary != null && !primary.isDynamic()) {
                    primary.setName(expected, SourceType.USER_DEFINED);
                } else {
                    Symbol created = table.createLabel(address, expected, SourceType.USER_DEFINED);
                    created.setPrimary();
                }
            }
            invalidateAnalysisCaches();
            Symbol readback = currentProgram.getSymbolTable().getPrimarySymbol(address);
            commit = readback != null && expected.equals(readback.getName());
            return commit;
        }
        catch (ghidra.util.exception.InvalidInputException | ghidra.util.exception.DuplicateNameException exception) {
            return false;
        }
        finally {
            currentProgram.endTransaction(transaction, commit);
        }
    }

    private JsonElement setAddressName(JsonObject params) throws Exception {
        requireKeys(params, Set.of("document", "address", "name"));
        requireDocument(params);
        return GSON.toJsonTree(applyAddressName(requireAddress(params, "address"), requireString(params, "name")));
    }

    private JsonElement setAddressesNames(JsonObject params) throws Exception {
        requireKeys(params, Set.of("document", "names"));
        requireDocument(params);
        if (!params.has("names") || !params.get("names").isJsonObject())
            throw new RequestFailure("invalid_request", "names must be an object of address -> name");
        Map<Address, List<AddressNameRequest>> requestsByAddress = new LinkedHashMap<>();
        JsonObject result = new JsonObject();
        for (Map.Entry<String, JsonElement> entry : params.getAsJsonObject("names").entrySet()) {
            try {
                Address address = parseReaAddress(entry.getKey());
                requestsByAddress.computeIfAbsent(address, ignored -> new ArrayList<>())
                    .add(new AddressNameRequest(entry.getKey(), address, entry.getValue().getAsString()));
            }
            catch (RequestFailure failure) {
                result.addProperty(entry.getKey(), false);
            }
        }
        for (List<AddressNameRequest> requests : requestsByAddress.values()) {
            String name = requests.get(0).name;
            boolean conflictingAliasNames = requests.stream()
                .anyMatch(request -> !request.name.equals(name));
            boolean success = false;
            if (!conflictingAliasNames) {
                try {
                    success = applyAddressName(requests.get(0).address, name);
                }
                catch (RequestFailure failure) {
                    // Keep per-address failures in the existing batch result shape.
                }
            }
            for (AddressNameRequest request : requests)
                result.addProperty(request.inputAddress, success);
        }
        return result;
    }

    private JsonArray listDocuments(JsonObject params) {
        requireKeys(params, Set.of());
        JsonArray result = new JsonArray();
        result.add(currentProgram.getName());
        return result;
    }

    private JsonArray listNames(JsonObject params) throws Exception {
        requireKeys(params, Set.of("document", "address"));
        requireDocument(params);
        List<InventoryItem> inventory = names();
        String requested = optionalString(params, "address");
        if (requested != null) {
            Address address = parseReaAddress(requested);
            inventory = inventory.stream()
                .filter(item -> item.address.equals(address))
                .toList();
        }
        return inventory(inventory, "symbol");
    }

    private JsonArray listProcedures(JsonObject params) throws Exception {
        requireKeys(params, Set.of("document"));
        requireDocument(params);
        List<InventoryItem> inventory = procedures().stream()
            .map(FunctionEntry::item)
            .toList();
        return inventory(inventory, "procedure");
    }

    private JsonArray listSegments(JsonObject params) {
        requireKeys(params, Set.of("document"));
        requireDocument(params);
        JsonArray result = new JsonArray();
        String imageBase = canonicalAddress(currentProgram.getImageBase());
        MemoryBlock[] blocks = currentProgram.getMemory().getBlocks();
        List<MemoryBlock> ordered = new ArrayList<>(List.of(blocks));
        ordered.sort(Comparator.comparing(MemoryBlock::getStart));
        for (MemoryBlock block : ordered) {
            JsonObject item = memoryRegion(block, imageBase);
            item.add("sections", new JsonArray());
            result.add(item);
        }
        return result;
    }

    private JsonArray listStrings(JsonObject params) throws Exception {
        requireKeys(params, Set.of("document", "address"));
        requireDocument(params);
        List<InventoryItem> inventory = strings();
        String requested = optionalString(params, "address");
        if (requested != null) {
            Address address = parseReaAddress(requested);
            inventory = inventory.stream()
                .filter(item -> item.address.equals(address))
                .toList();
        }
        return inventory(inventory, "string");
    }

    private JsonElement procedureAddress(JsonObject params) throws Exception {
        requireKeys(params, Set.of("document", "procedure"));
        requireDocument(params);
        return GSON.toJsonTree(canonicalAddress(resolveProcedure(requireString(params, "procedure")).getEntryPoint()));
    }

    private JsonObject containingProcedure(JsonObject params) {
        requireKeys(params, Set.of("document", "address"));
        requireDocument(params);
        Address query = requireAddress(params, "address");
        Function function = currentProgram.getFunctionManager().getFunctionAt(query);
        if (function == null && query.isMemoryAddress()) {
            function = currentProgram.getFunctionManager().getFunctionContaining(query);
        }
        JsonObject result = new JsonObject();
        result.addProperty("query_address", canonicalAddress(query));
        if (function != null) {
            result.addProperty("found", true);
            result.add("procedure", procedureIdentity(function));
            return result;
        }
        result.addProperty("found", false);
        result.add("procedure", JsonNull.INSTANCE);
        boolean inside = query.isMemoryAddress() && currentProgram.getMemory().contains(query);
        result.addProperty("reason", inside ? "not_in_procedure" : "outside_segments");
        return result;
    }

    private JsonArray search(JsonObject params, boolean procedureSearch) throws Exception {
        requireKeys(
            params,
            Set.of("pattern", "mode", "case_sensitive", "document")
        );
        requireDocument(params);
        String expression = requireString(params, "pattern");
        String mode = requireString(params, "mode");
        if (!mode.equals("literal") && !mode.equals("regex")) {
            throw new RequestFailure("invalid_request", "mode must be literal or regex");
        }
        boolean caseSensitive = requireBoolean(params, "case_sensitive");
        List<InventoryItem> inventory = procedureSearch
            ? procedures().stream().map(FunctionEntry::item).toList()
            : strings();
        ValueMatcher matcher = mode.equals("literal")
            ? literalMatcher(expression, caseSensitive)
            : regexMatcher(expression, caseSensitive);
        JsonArray items = new JsonArray();
        for (InventoryItem item : inventory) {
            monitor.checkCancelled();
            if (!matcher.matches(item.value)) {
                continue;
            }
            items.add(resultItem(item, null));
        }
        return items;
    }

    private List<InventoryItem> names() throws Exception {
        if (nameInventory != null) {
            return nameInventory;
        }
        List<InventoryItem> result = new ArrayList<>();
        SymbolIterator symbols = currentProgram.getSymbolTable().getAllSymbols(true);
        while (symbols.hasNext()) {
            monitor.checkCancelled();
            Symbol symbol = symbols.next();
            Address address = symbol.getAddress();
            if (!address.isMemoryAddress() && !address.isExternalAddress()) {
                continue;
            }
            JsonObject facts = new JsonObject();
            facts.addProperty("primary", symbol.isPrimary());
            facts.addProperty("dynamic", symbol.isDynamic());
            facts.addProperty("external", symbol.isExternal());
            facts.addProperty("type", normalizedSymbolType(symbol));
            facts.addProperty("source", normalizedSource(symbol.getSource()));
            result.add(new InventoryItem(address, symbol.getName(true), facts));
        }
        result.sort(INVENTORY_ORDER);
        nameInventory = List.copyOf(result);
        return nameInventory;
    }

    private List<FunctionEntry> procedures() throws Exception {
        if (procedureInventory != null) {
            return procedureInventory;
        }
        List<FunctionEntry> result = new ArrayList<>();
        Set<Address> seen = new HashSet<>();
        appendFunctions(result, seen, currentProgram.getFunctionManager().getFunctions(true));
        appendFunctions(result, seen, currentProgram.getFunctionManager().getExternalFunctions());
        result.sort((left, right) -> INVENTORY_ORDER.compare(left.item, right.item));
        procedureInventory = List.copyOf(result);
        return procedureInventory;
    }

    private void appendFunctions(
            List<FunctionEntry> destination,
            Set<Address> seen,
            FunctionIterator functions) throws Exception {
        while (functions.hasNext()) {
            monitor.checkCancelled();
            Function function = functions.next();
            if (!seen.add(function.getEntryPoint())) {
                continue;
            }
            JsonObject facts = new JsonObject();
            facts.addProperty("external", function.isExternal());
            facts.addProperty("thunk", function.isThunk());
            Function target = function.isThunk() ? function.getThunkedFunction(false) : null;
            if (target == null) {
                facts.add("thunk_target", JsonNull.INSTANCE);
            }
            else {
                facts.addProperty("thunk_target", canonicalAddress(target.getEntryPoint()));
            }
            Symbol symbol = function.getSymbol();
            InventoryItem item = new InventoryItem(
                function.getEntryPoint(),
                symbol == null ? function.getName() : symbol.getName(true),
                facts
            );
            destination.add(new FunctionEntry(function, item));
        }
    }

    private List<InventoryItem> strings() throws Exception {
        if (stringInventory != null) {
            return stringInventory;
        }		List<InventoryItem> result = new ArrayList<>();
		// Ghidra's DEX loader defines pseudo-string "align" markers inside the
		// method_bytecode block. Pool strings are the only admitted DEX strings;
		// ReaGhidraPrepareDex defines them in the .dex block.
		MemoryBlock dexBlock = currentProgram.getMemory().getBlock(".dex");
		boolean restrictToDex = dexBlock != null
			&& currentProgram.getLanguageID().getIdAsString().startsWith("Dalvik:");
		DataIterator dataItems = currentProgram.getListing().getDefinedData(true);
		while (dataItems.hasNext()) {
			monitor.checkCancelled();
			Data data = dataItems.next();
			if (!data.hasStringValue()) {
				continue;
			}
			if (restrictToDex && !dexBlock.contains(data.getAddress())) {
				continue;
			}
            StringDataInstance instance = StringDataInstance.getStringDataInstance(data);
            String value = instance.getStringValue();
            if (value == null) {
                continue;
            }
            JsonObject facts = new JsonObject();
            String charset = instance.getCharsetName();
            facts.addProperty("encoding", charset == null || charset.isEmpty() ? "unknown" : charset);
            facts.addProperty(
                "termination",
                instance.isMissingNullTerminator() ? "missing" : "present_or_not_required"
            );
            facts.addProperty("byte_length", Math.max(0, data.getLength()));
            result.add(new InventoryItem(data.getAddress(), value, facts));
        }
        result.sort(INVENTORY_ORDER);
        stringInventory = List.copyOf(result);
        return stringInventory;
    }

    private Function resolveProcedure(String value) throws Exception {
        // Explicit address syntax wins; an unprefixed identifier is first an
        // exact symbol name, even when every character is a hexadecimal digit.
        boolean explicitAddress = isExplicitReaAddress(value);
        if (!explicitAddress) {
            List<Function> matches = new ArrayList<>();
            for (FunctionEntry entry : procedures()) {
                monitor.checkCancelled();
                Function function = entry.function;
                Symbol symbol = function.getSymbol();
                String qualified = symbol == null ? function.getName() : symbol.getName(true);
                boolean matchesName = function.getName().equals(value) || qualified.equals(value);
                if (!matchesName) {
                    // Imported labels (for example Mach-O _main) can share a
                    // function entry without becoming its primary symbol. Only
                    // exact entries qualify; an interior label is not a selector.
                    for (Symbol entrySymbol : currentProgram.getSymbolTable().getSymbols(function.getEntryPoint())) {
                        monitor.checkCancelled();
                        if (entrySymbol.getName().equals(value) || entrySymbol.getName(true).equals(value)) {
                            matchesName = true;
                            break;
                        }
                    }
                }
                if (matchesName) matches.add(function);
            }
            if (matches.size() > 1)
                throw new RequestFailure("ambiguous", "Ghidra procedure name is ambiguous: " + value +
                    "; select an exact entry address from " + matches.stream()
                        .map(function -> canonicalAddress(function.getEntryPoint())).toList());
            if (matches.size() == 1) return matches.get(0);
        }
        // Retain legacy bare-hex address input only when no symbol matches.
        Address address = explicitAddress ? parseReaAddress(value) : tryParseAddress(value);
        if (address == null)
            throw new RequestFailure("not_found", "Unknown Ghidra procedure name or address: " + value);
        Function function = currentProgram.getFunctionManager().getFunctionAt(address);
        if (function == null && address.isMemoryAddress())
            function = currentProgram.getFunctionManager().getFunctionContaining(address);
        if (function == null)
            throw new RequestFailure("not_found", "No procedure exists at the requested address: " + value);
        return function;
    }

    private JsonObject nativeApiBoundary(
        Function function,
        DecompileResults decompilation
    ) throws Exception {
        if (decompilation == null || decompilation.getHighFunction() == null) {
            return unavailableNativeApiBoundary(
                "Ghidra has no HighFunction model for an external or bodyless procedure"
            );
        }

        HighFunction highFunction = decompilation.getHighFunction();
        FunctionPrototype prototype = highFunction.getFunctionPrototype();
        String signatureSource = function
            .getSignatureSource()
            .name()
            .toLowerCase(Locale.ROOT);
        JsonObject result = new JsonObject();
        result.addProperty("available", true);
        result.addProperty("provenance", "ghidra-high-function");
        result.addProperty("signature_source", signatureSource);
        result.add("call_model_adjustments", swiftErrorCalls.observations(function));
        result.add("runtime_call_signatures", runtimeCalls.observations(function));
        String callingConvention = prototype.getModelName();
        result.addProperty(
            "calling_convention",
            callingConvention == null || callingConvention.isBlank()
                ? "unknown"
                : callingConvention
        );
        result.add(
            "return_type",
            inferredBoundaryType(
                "return",
                null,
                null,
                prototype.getReturnType(),
                prototype.getReturnStorage().toString(),
                false,
                signatureSource
            )
        );

        JsonArray parameters = new JsonArray();
        result.add("parameters", parameters);

        JsonArray jumpTables = new JsonArray();
        result.add("jump_tables", jumpTables);

        JsonObject pseudocode = new JsonObject();
        pseudocode.addProperty("classification", "decompiler-generated-non-source");
        pseudocode.addProperty("compilable", false);
        result.add("pseudocode", pseudocode);

        JsonArray artifacts = new JsonArray();
        artifacts.add("recovered-signature");
        artifacts.add("register-and-stack-variables");
        artifacts.add("compiler-generated-control-flow");
        artifacts.add("pointer-arithmetic");
        artifacts.add("pseudocode");
        result.add("decompiler_artifacts", artifacts);

        JsonArray limitations = new JsonArray();
        limitations.add(
            "Types and calling conventions are Ghidra decompiler observations, not source declarations."
        );
        limitations.add(
            "Register variables, compiler-generated blocks, and pointer arithmetic remain decompiler artifacts."
        );
        limitations.add(
            "Pseudocode is neither original source nor guaranteed to compile."
        );
        result.add("limitations", limitations);
        for (int index = 0; index < prototype.getNumParams(); index += 1) {
            HighSymbol parameter = prototype.getParam(index);
            if (parameter == null) {
                continue;
            }
            parameters.add(
                inferredBoundaryType(
                    "parameter",
                    index,
                    parameter.getName(),
                    parameter.getDataType(),
                    parameter.getStorage().toString(),
                    parameter.isTypeLocked(),
                    signatureSource
                )
            );
        }

        JumpTable[] recoveredJumpTables = highFunction.getJumpTables();
        List<ClangNode> caseTokens = new ArrayList<>();
        if (decompilation.getCCodeMarkup() != null) {
            decompilation.getCCodeMarkup().flatten(caseTokens);
        }
        for (int index = 0; index < recoveredJumpTables.length; index += 1) {
            if (swiftEnumSwitches != null && swiftEnumSwitches.owns(recoveredJumpTables[index].getSwitchAddress())) continue;
            jumpTables.add(inferredJumpTable(recoveredJumpTables[index], caseTokens));
        }
        if (swiftEnumSwitches != null) jumpTables.addAll(swiftEnumSwitches.tables(function));
        limitations.add("On supported non-Windows AArch64 Mach-O inputs, REA+ can restore signed-word Swift enum dispatches from verified ABI metadata, accessor and instruction flow. Generated switch overrides are analysis metadata. Recovery budgets are 4096 cases, 100000 CFG/reaching-definition work units per candidate function and 256 nested queries; unsupported or exhausted paths remain unrecovered, not complete.");
        return result;
    }

    private static JsonObject unavailableNativeApiBoundary(String reason) {
        JsonObject unavailable = new JsonObject();
        unavailable.addProperty("available", false);
        unavailable.addProperty("reason", reason);
        JsonArray unknowns = new JsonArray();
        unknowns.add("Return and parameter boundary types are unavailable.");
        unknowns.add("Jump-table mappings are unavailable.");
        unavailable.add("residual_unknowns", unknowns);
        return unavailable;
    }

    private static JsonObject inferredBoundaryType(
        String role,
        Integer ordinal,
        String name,
        DataType dataType,
        String storage,
        boolean typeLocked,
        String signatureSource
    ) {
        JsonObject result = new JsonObject();
        result.addProperty("role", role);
        if (ordinal == null) {
            result.add("ordinal", JsonNull.INSTANCE);
        }
        else {
            result.addProperty("ordinal", ordinal);
        }
        if (name == null || name.isBlank()) {
            result.add("name", JsonNull.INSTANCE);
        }
        else {
            result.addProperty("name", name);
        }
        result.addProperty("data_type", dataType.getDisplayName());
        int dataTypeLength = dataType.getLength();
        if (dataTypeLength < 0) {
            result.add("size_bytes", JsonNull.INSTANCE);
        }
        else {
            result.addProperty("size_bytes", dataTypeLength);
        }
        if (storage.isBlank()) {
            result.add("storage", JsonNull.INSTANCE);
        }
        else {
            result.addProperty("storage", storage);
        }
        result.addProperty(
            "confidence",
            inferenceConfidence(signatureSource, typeLocked)
        );

        JsonArray evidence = new JsonArray();
        evidence.add(
            inferenceEvidence(
                "signature-source",
                "ghidra-function-manager",
                "Function signature source is " + signatureSource + "."
            )
        );
        evidence.add(
            inferenceEvidence(
                "decompiler-type",
                "ghidra-high-function",
                "HighFunction recovered data type " + dataType.getDisplayName() + "."
            )
        );
        if (typeLocked) {
            evidence.add(
                inferenceEvidence(
                    "type-lock",
                    "ghidra-high-symbol",
                    "The decompiler marks this parameter type as locked."
                )
            );
        }
        result.add("evidence", evidence);

        JsonArray artifacts = new JsonArray();
        artifacts.add("recovered-signature");
        if (!storage.isBlank()) {
            artifacts.add("register-or-stack-storage");
        }
        if (name != null && (name.startsWith("param_") || name.startsWith("unaff_"))) {
            artifacts.add("compiler-generated-variable");
        }
        result.add("decompiler_artifacts", artifacts);
        return result;
    }

    private JsonObject inferredJumpTable(
        JumpTable jumpTable,
        List<ClangNode> caseTokens
    ) throws Exception {
        JsonObject result = new JsonObject();
        result.addProperty(
            "dispatch_address",
            canonicalAddress(jumpTable.getSwitchAddress())
        );
        JumpTable.LoadTable[] loadTables = jumpTable.getLoadTables();
        RecoveredAArch64RelativeTable recoveredAArch64 =
            recoverAArch64RelativeTable(jumpTable);
        if (recoveredAArch64 != null && loadTables.length > 0) {
            // A decoded table only adds evidence when Ghidra's own load table
            // describes the same bytes; any disagreement keeps Ghidra's view.
            boolean agrees = false;
            for (JumpTable.LoadTable loadTable : loadTables) {
                if (loadTable.getAddress().equals(recoveredAArch64.tableAddress) &&
                    loadTable.getSize() == recoveredAArch64.entrySize &&
                    loadTable.getNum() == recoveredAArch64.mappings.size()) {
                    agrees = true;
                }
            }
            if (!agrees) recoveredAArch64 = null;
        }
        List<Address> referencedDataAddresses = loadTables.length == 0
            ? dispatchPathDataReferences(jumpTable)
            : List.of();
        JsonArray dataSources = new JsonArray();
        for (int index = 0; index < loadTables.length; index += 1) {
            monitor.checkCancelled();
            JumpTable.LoadTable loadTable = loadTables[index];
            JsonObject source = new JsonObject();
            source.addProperty("address", canonicalAddress(loadTable.getAddress()));
            source.addProperty("provenance", "ghidra-decompiler-load-table");
            int entrySize = loadTable.getSize();
            int entryCount = loadTable.getNum();
            if (entrySize > 0) source.addProperty("entry_size_bytes", entrySize);
            else source.add("entry_size_bytes", JsonNull.INSTANCE);
            if (entryCount > 0) source.addProperty("entry_count", entryCount);
            else source.add("entry_count", JsonNull.INSTANCE);
            source.addProperty(
                "confidence",
                entrySize > 0 && entryCount > 0 ? "high" : "medium"
            );
            JsonArray evidence = new JsonArray();
            evidence.add(
                inferenceEvidence(
                    "jump-table",
                    "ghidra-high-function",
                    "Decompiler load table starts at " +
                    canonicalAddress(loadTable.getAddress()) +
                    "."
                )
            );
            source.add("evidence", evidence);
            dataSources.add(source);
        }
        if (recoveredAArch64 != null && loadTables.length == 0) {
            JsonObject source = new JsonObject();
            source.addProperty(
                "address",
                canonicalAddress(recoveredAArch64.tableAddress)
            );
            source.addProperty("provenance", recoveredAArch64.entrySize == 1 ? "ghidra-aarch64-byte-table" : "ghidra-aarch64-halfword-table");
            source.addProperty("entry_size_bytes", recoveredAArch64.entrySize);
            source.addProperty("entry_count", recoveredAArch64.mappings.size());
            source.addProperty("confidence", "high");
            JsonArray evidence = new JsonArray();
            evidence.add(
                inferenceEvidence(
                    "jump-table",
                    "ghidra-instruction-and-memory",
                    "Decoded " + recoveredAArch64.mappings.size() + " " +
                    (recoveredAArch64.signedEntries ? "signed" : "unsigned") +
                    " entries of size " + recoveredAArch64.entrySize + " bytes from " + canonicalAddress(recoveredAArch64.tableAddress) +
                    "; the AArch64 ADRP/ADD table, indexed load, ADR base, ADD" +
                    (recoveredAArch64.offsetShift == 0 ? "" : " LSL #" + recoveredAArch64.offsetShift) +
                    "/BR chain uses a selector bounded by CMP #" + recoveredAArch64.compareImmediate +
                    " and " + recoveredAArch64.guardMnemonic + " on one straight-line path" +
                    (recoveredAArch64.nullTarget == null
                        ? "."
                        : "; zero entries are routed by CBZ to " + canonicalAddress(recoveredAArch64.nullTarget) + ".")
                )
            );
            source.add("evidence", evidence);
            dataSources.add(source);
        }
        for (int index = 0; index < referencedDataAddresses.size(); index += 1) {
            Address address = referencedDataAddresses.get(index);
            if (
                recoveredAArch64 != null &&
                recoveredAArch64.tableAddress.equals(address)
            ) {
                continue;
            }
            JsonObject source = new JsonObject();
            source.addProperty("address", canonicalAddress(address));
            source.addProperty(
                "provenance",
                "ghidra-dispatch-block-data-reference"
            );
            source.add("entry_size_bytes", JsonNull.INSTANCE);
            source.add("entry_count", JsonNull.INSTANCE);
            source.addProperty("confidence", "medium");
            JsonArray evidence = new JsonArray();
            evidence.add(
                inferenceEvidence(
                    "jump-table",
                    "ghidra-reference-manager",
                    "The dispatch block or an immediate predecessor contains a typed data reference to " +
                    canonicalAddress(address) +
                    "."
                )
            );
            source.add("evidence", evidence);
            dataSources.add(source);
        }
        result.add("data_sources", dataSources);
        Address[] targets = jumpTable.getCases();
        TypedJumpTableCases typedCases = typedJumpTableCases(jumpTable, caseTokens);
        // Table indices identify the register bounded by CMP. Typed labels may
        // instead identify a selector before normalization (for example, SUB
        // index, selector, #10). Do not merge those distinct value identities.
        if (recoveredAArch64 != null && recoveredAArch64.priorSelectorDefinition != null) {
            typedCases.limitations.add(
                "REA+ decoded the relative table, but the compared selector has an earlier register definition at " +
                canonicalAddress(recoveredAArch64.priorSelectorDefinition) + "; its table indices are not proven to use the typed switch selector's case values. Ghidra's typed labels are retained and additional case labels remain unknown."
            );
            recoveredAArch64 = null;
        }
        if (recoveredAArch64 != null) {
            for (Map.Entry<Long, Address> typed : typedCases.cases.entrySet()) {
                long value = typed.getKey();
                if (value < 0 || value >= recoveredAArch64.mappings.size()) {
                    typedCases.limitations.add("Typed case labels and decoded table indices do not use a verified common selector; Ghidra's typed labels are retained.");
                    recoveredAArch64 = null;
                    break;
                }
                RecoveredAArch64Mapping decoded = recoveredAArch64.mappings.get((int) value);
                boolean divertedZero = decoded.nullEntry && typed.getValue().equals(recoveredAArch64.unreachableZeroTarget);
                if (!typed.getValue().equals(decoded.targetAddress) && !divertedZero) {
                    typedCases.limitations.add("Typed case evidence and the decoded relative table disagree on a destination; Ghidra's typed labels are retained.");
                    recoveredAArch64 = null;
                    break;
                }
            }
        }
        JsonArray mappings = new JsonArray();
        JsonArray defaultTargets = new JsonArray();
        for (Address target : typedCases.defaults) {
            defaultTargets.add(typedJumpTableTarget(target, jumpTable, "Typed default label"));
        }
        Set<Address> coveredTargets = new HashSet<>(typedCases.cases.values());
        coveredTargets.addAll(typedCases.defaults);
        if (recoveredAArch64 != null && recoveredAArch64.unreachableZeroTarget != null) {
            Address unreachable = recoveredAArch64.unreachableZeroTarget;
            coveredTargets.add(unreachable);
            for (RecoveredAArch64Mapping recovered : recoveredAArch64.mappings) {
                if (recovered.nullEntry && unreachable.equals(typedCases.cases.get((long) recovered.tableIndex))) {
                    typedCases.cases.remove((long) recovered.tableIndex);
                }
            }
            typedCases.limitations.add(
                "Ghidra recovered destination " + canonicalAddress(unreachable) +
                " as the zero-offset decode of the relative table, but the CBZ before the dispatch diverts zero entries to " +
                canonicalAddress(recoveredAArch64.nullTarget) + ", so the indirect branch never reaches it for an in-range case."
            );
        }
        if (recoveredAArch64 != null) {
            for (int index = 0; index < recoveredAArch64.mappings.size(); index += 1) {
                monitor.checkCancelled();
                RecoveredAArch64Mapping recovered = recoveredAArch64.mappings.get(index);
                if (
                    typedCases.unknownTargets.contains(recovered.targetAddress) ||
                    typedCases.ambiguousValues.contains((long) recovered.tableIndex)
                ) continue;
                JsonObject mapping = new JsonObject();
                mapping.addProperty("case_value", recovered.tableIndex);
                String targetAddress = canonicalAddress(recovered.targetAddress);
                mapping.addProperty("target_address", targetAddress);
                mapping.addProperty("confidence", "high");
                JsonArray evidence = new JsonArray();
                evidence.add(
                    inferenceEvidence(
                        "jump-table",
                        "ghidra-instruction-and-memory",
                        "Case value " + recovered.tableIndex + (recoveredAArch64.entrySize == 1 ? " indexes byte " : " indexes halfword at byte offset ") +
                        (recovered.tableIndex * recoveredAArch64.entrySize) + " at " + canonicalAddress(recoveredAArch64.tableAddress) +
                        (recovered.nullEntry
                            ? "; the entry is zero, so the CBZ before the dispatch branches to " + targetAddress + "."
                            : "; the loaded " + (recoveredAArch64.signedEntries ? "signed" : "unsigned") +
                              " entry " + recovered.encodedEntry + " selects a " +
                              (recoveredAArch64.offsetShift == 2 ? "four-byte instruction" : "byte") +
                              " offset from " + canonicalAddress(recoveredAArch64.branchBase) + ", reaching " + targetAddress + ".")
                    )
                );
                mapping.add("evidence", evidence);
                if (!typedCases.cases.containsKey((long) recovered.tableIndex)) {
                    mappings.add(mapping);
                }
                coveredTargets.add(recovered.targetAddress);
            }
        }
        for (Map.Entry<Long, Address> entry : typedCases.cases.entrySet()) {
            JsonObject mapping = typedJumpTableTarget(
                entry.getValue(),
                jumpTable,
                "Typed case value " + entry.getKey()
            );
            mapping.addProperty("case_value", entry.getKey());
            mappings.add(mapping);
        }
        Set<Address> emittedUnknownTargets = new HashSet<>();
        for (int index = 0; index < targets.length; index += 1) {
            monitor.checkCancelled();
            boolean unresolvedToken = typedCases.unknownTargets.contains(targets[index]);
            if (coveredTargets.contains(targets[index]) && !unresolvedToken) continue;
            if (!emittedUnknownTargets.add(targets[index])) continue;
            JsonObject mapping = new JsonObject();
            mapping.add("case_value", JsonNull.INSTANCE);
            String targetAddress = canonicalAddress(targets[index]);
            mapping.addProperty("target_address", targetAddress);
            // Ghidra's recovered case-to-target relation does not identify
            // which backing load table produced an individual case. Keep the
            // table inventory and recovered mappings separate instead of
            // attaching every table address to every target.
            mapping.addProperty("confidence", "medium");
            JsonArray evidence = new JsonArray();
            evidence.add(
                inferenceEvidence(
                    "jump-table",
                    "ghidra-high-function",
                    "Ghidra recovered target " +
                          targetAddress +
                          " at dispatch " +
                          canonicalAddress(jumpTable.getSwitchAddress()) +
                          ", but no unambiguous, exactly representable case label or default relationship was available."
                )
            );
            mapping.add("evidence", evidence);
            mappings.add(mapping);
        }
        result.add("mappings", mappings);
        result.add("default_targets", defaultTargets);
        JsonArray limitations = new JsonArray();
        for (String limitation : typedCases.limitations) limitations.add(limitation);
        if (defaultTargets.isEmpty()) {
            limitations.add(
                "Ghidra exposed no typed default label with an unambiguous relationship to a recovered destination of this dispatch; default or out-of-range handling remains unknown."
            );
        }
        if (loadTables.length == 0 && referencedDataAddresses.isEmpty()) {
            limitations.add(
                "Ghidra recovered targets but exposed no backing load-table or dispatch-block data address."
            );
        }
        if (
            recoveredAArch64 == null &&
            loadTables.length == 0 &&
            !referencedDataAddresses.isEmpty()
        ) {
            limitations.add(
                "Load-table metadata was absent; table-level candidate ownership is inferred from typed data references in the dispatch block and its immediate control-flow predecessors, but candidates are not assigned to individual mappings."
            );
        }
        if (!emittedUnknownTargets.isEmpty()) {
            limitations.add(
                "Some recovered destinations lack an unambiguous, exactly representable case/default relationship; their case values remain unknown. Unequal label and destination arrays are never paired by index."
            );
        }
        if (recoveredAArch64 == null && loadTables.length == 0 && currentProgram.getLanguageID().getIdAsString().startsWith("AARCH64:")) {
            limitations.add("REA+ did not verify a supported signed or unsigned byte/halfword relative dispatch chain with exact unsigned bounds and register definitions; unsupported encodings and ambiguous bounds remain unknown.");
        }
        if (targets.length == 0) {
            limitations.add(
                "Ghidra exposed a jump-table dispatch without recovered case targets."
            );
        }
        result.add("limitations", limitations);
        return result;
    }

    private static final class TypedJumpTableCases {
        private final Map<Long, Address> cases = new TreeMap<>();
        private final Set<Address> defaults = new java.util.TreeSet<>();
        private final Set<Address> unknownTargets = new HashSet<>();
        private final Set<Long> ambiguousValues = new HashSet<>();
        private final Set<String> limitations = new java.util.LinkedHashSet<>();
    }

    private TypedJumpTableCases typedJumpTableCases(
        JumpTable jumpTable,
        List<ClangNode> tokens
    ) throws Exception {
        TypedJumpTableCases result = new TypedJumpTableCases();
        Set<Address> targets = new HashSet<>();
        for (Address target : jumpTable.getCases()) targets.add(target);
        for (ClangNode node : tokens) {
            monitor.checkCancelled();
            if (!(node instanceof ClangCaseToken token)) continue;
            PcodeOp operation = token.getPcodeOp();
            if (operation == null || operation.getParent() == null) continue;
            PcodeBlockBasic block = operation.getParent();
            Address target = block.getStart();
            if (!targets.contains(target)) continue;
            PcodeOp dispatch = null;
            boolean ambiguousDispatch = false;
            boolean includesDispatch = false;
            for (int index = 0; index < block.getInSize(); index += 1) {
                PcodeBlock predecessor = block.getIn(index);
                if (!(predecessor instanceof PcodeBlockBasic basic)) continue;
                PcodeOp last = basic.getLastOp();
                if (last == null || last.getOpcode() != PcodeOp.BRANCHIND) continue;
                if (last.getSeqnum().getTarget().equals(jumpTable.getSwitchAddress())) {
                    includesDispatch = true;
                }
                if (dispatch != null && dispatch != last) ambiguousDispatch = true;
                dispatch = last;
            }
            if (!includesDispatch) continue;
            if (ambiguousDispatch) {
                result.unknownTargets.add(target);
                result.limitations.add(
                    "A typed case/default block has multiple indirect dispatch predecessors; REA+ cannot attribute its label to one switch."
                );
                continue;
            }
            // Default is a typed label role, not an OFF sentinel: Ghidra can
            // encode a default token with an ordinary in-range case value.
            if ("default".equals(token.getText())) {
                result.defaults.add(target);
                continue;
            }
            Long value = exactTypedCaseValue(token);
            if (value == null) {
                result.unknownTargets.add(target);
                result.limitations.add(
                    "Typed case label " + token.getText() +
                    " has encoded unsigned magnitude " + Long.toUnsignedString(token.getValue()) +
                    " at recovered target " + canonicalAddress(target) +
                    " for dispatch " + canonicalAddress(jumpTable.getSwitchAddress()) +
                    "; the label is nonliteral, inconsistent with its encoded magnitude, or outside the exact JSON integer range, so its numeric case value remains unknown."
                );
                continue;
            }
            if (result.ambiguousValues.contains(value)) {
                result.unknownTargets.add(target);
                continue;
            }
            Address previous = result.cases.putIfAbsent(value, target);
            if (previous != null && !previous.equals(target)) {
                result.cases.remove(value);
                result.ambiguousValues.add(value);
                result.unknownTargets.add(previous);
                result.unknownTargets.add(target);
                result.limitations.add(
                    "Typed tokens assign one case value to different recovered destinations; that case remains unknown."
                );
            }
        }
        return result;
    }

    private static Long exactTypedCaseValue(ClangCaseToken token) {
        String text = token.getText();
        if (text == null || !text.matches("-?(?:0[xX][0-9a-fA-F]+|[0-9]+)")) return null;
        boolean negative = text.startsWith("-");
        String literal = negative ? text.substring(1) : text;
        BigInteger magnitude = literal.startsWith("0x") || literal.startsWith("0X")
            ? new BigInteger(literal.substring(2), 16)
            : new BigInteger(literal, 10);
        // Negative numeric tokens carry an unsigned magnitude in OFF, so
        // getValue()/getScalar() alone would incorrectly emit positive cases.
        if (!magnitude.equals(new BigInteger(Long.toUnsignedString(token.getValue())))) return null;
        BigInteger value = negative ? magnitude.negate() : magnitude;
        if (value.abs().compareTo(BigInteger.valueOf(9007199254740991L)) > 0) return null;
        return value.longValueExact();
    }

    private static JsonObject typedJumpTableTarget(
        Address target,
        JumpTable table,
        String label
    ) {
        JsonObject result = new JsonObject();
        String address = canonicalAddress(target);
        result.addProperty("target_address", address);
        result.addProperty("confidence", "high");
        JsonArray evidence = new JsonArray();
        evidence.add(inferenceEvidence(
            "jump-table",
            "ghidra-clang-case-token",
            label + " belongs to the p-code block starting at recovered target " +
            address + "; its unique indirect dispatch predecessor is " +
            canonicalAddress(table.getSwitchAddress()) + "."
        ));
        result.add("evidence", evidence);
        return result;
    }

    private static final class RecoveredAArch64Mapping {
        private final int tableIndex;
        private final Address targetAddress;
        private final long encodedEntry;
        private final boolean nullEntry;

        private RecoveredAArch64Mapping(
            int tableIndex,
            Address targetAddress,
            long encodedEntry,
            boolean nullEntry
        ) {
            this.tableIndex = tableIndex;
            this.targetAddress = targetAddress;
            this.encodedEntry = encodedEntry;
            this.nullEntry = nullEntry;
        }
    }

    private static final class RecoveredAArch64RelativeTable {
        private final Address tableAddress;
        private final Address branchBase;
        private final int entrySize;
        private final Address priorSelectorDefinition;
        private final boolean signedEntries;
        private final int offsetShift;
        private final String guardMnemonic;
        private final long compareImmediate;
        private final Address nullTarget;
        private final Address unreachableZeroTarget;
        private final List<RecoveredAArch64Mapping> mappings;

        private RecoveredAArch64RelativeTable(
            Address tableAddress,
            Address branchBase,
            int entrySize,
            Address priorSelectorDefinition,
            boolean signedEntries,
            int offsetShift,
            String guardMnemonic,
            long compareImmediate,
            Address nullTarget,
            Address unreachableZeroTarget,
            List<RecoveredAArch64Mapping> mappings
        ) {
            this.tableAddress = tableAddress;
            this.branchBase = branchBase;
            this.entrySize = entrySize;
            this.priorSelectorDefinition = priorSelectorDefinition;
            this.signedEntries = signedEntries;
            this.offsetShift = offsetShift;
            this.guardMnemonic = guardMnemonic;
            this.compareImmediate = compareImmediate;
            this.nullTarget = nullTarget;
            this.unreachableZeroTarget = unreachableZeroTarget;
            this.mappings = mappings;
        }
    }

    private static final Pattern AARCH64_DISPATCH_ADD = Pattern.compile(
        "(?i)^([wx]\\d+),\\s*([wx]\\d+),\\s*([wx]\\d+)(?:,\\s*LSL\\s*#(?:0x)?([0-9a-f]+))?$"
    );
    private static final Pattern AARCH64_TABLE_LOAD = Pattern.compile(
        "(?i)^([wx]\\d+),\\s*\\[([wx]\\d+),\\s*([wx]\\d+)(?:,\\s*(LSL|UXTW)\\s*(?:#(?:0x)?([0-9a-f]+))?)?\\s*\\]$"
    );
    private static final Pattern AARCH64_REGISTER_AND_ADDRESS = Pattern.compile(
        "(?i)^([wx]\\d+),\\s*(0x[0-9a-f]+)$"
    );
    private static final Pattern AARCH64_ADD_IMMEDIATE = Pattern.compile(
        "(?i)^([wx]\\d+),\\s*([wx]\\d+),\\s*#?(0x[0-9a-f]+|[0-9]+)$"
    );
    private static final Pattern AARCH64_COMPARE_IMMEDIATE = Pattern.compile(
        "(?i)^([wx]\\d+),\\s*#?(0x[0-9a-f]+|[0-9]+)$"
    );
    private static final Pattern AARCH64_MOVE_REGISTER = Pattern.compile(
        "(?i)^([wx]\\d+),\\s*([wx]\\d+)$"
    );
    private static final Set<String> AARCH64_FLAG_PRESERVING =
        Set.of("MOV", "ADRP", "ADR", "ADD");

    /**
     * Recover only directly verified AArch64 relative branch tables:
     * ADRP/ADD table base, LDRB/LDRH/LDRSB/LDRSH entry load with an exact
     * index scale, ADR branch base, optional CBZ on the loaded entry, and
     * ADD (byte or LSL #2 scale)/BR, with a selector bounded by CMP #imm and an
     * unsigned B.HI or B.CS/B.HS guard on one straight-line path. Any other
     * instruction sequence keeps its case labels unknown.
     */
    private RecoveredAArch64RelativeTable recoverAArch64RelativeTable(
        JumpTable jumpTable
    ) throws Exception {
        if (!currentProgram.getLanguageID().getIdAsString().startsWith("AARCH64:")) {
            return null;
        }
        Function function = containingFunction(jumpTable.getSwitchAddress());
        if (function == null) return null;

        List<Instruction> instructions = new ArrayList<>();
        InstructionIterator iterator = currentProgram.getListing().getInstructions(
            function.getBody(), true
        );
        while (iterator.hasNext()) {
            monitor.checkCancelled();
            Instruction instruction = iterator.next();
            instructions.add(instruction);
            if (instruction.getAddress().equals(jumpTable.getSwitchAddress())) break;
        }
        int branchIndex = instructions.size() - 1;
        if (branchIndex < 1 || !mnemonic(instructions.get(branchIndex)).equals("BR")) {
            return null;
        }
        Set<String> recoveredTargetSet = new HashSet<>();
        for (Address target : jumpTable.getCases()) recoveredTargetSet.add(canonicalAddress(target));
        if (recoveredTargetSet.isEmpty()) return null;
        return matchAArch64RelativeDispatch(
            instructions,
            branchIndex,
            recoveredTargetSet,
            dispatchPathDataReferences(jumpTable)
        );
    }

    private RecoveredAArch64RelativeTable matchAArch64RelativeDispatch(
        List<Instruction> instructions,
        int branchIndex,
        Set<String> recoveredTargetSet,
        List<Address> dataAddresses
    ) throws Exception {
        String branchRegister = normalizedRegister(operands(instructions.get(branchIndex)));

        // ADD Xd, Xn, Xm{, LSL #s}; BR Xd. LSL applies to Xm only.
        Instruction dispatchAdd = instructions.get(branchIndex - 1);
        if (!mnemonic(dispatchAdd).equals("ADD")) return null;
        java.util.regex.Matcher addMatcher = AARCH64_DISPATCH_ADD.matcher(operands(dispatchAdd));
        if (!addMatcher.matches() || !addMatcher.group(1).toLowerCase(Locale.ROOT).startsWith("x")) return null;
        if (!normalizedRegister(addMatcher.group(1)).equals(branchRegister)) return null;
        int offsetShift = addMatcher.group(4) == null ? 0 : Integer.parseInt(addMatcher.group(4), 16);
        if (offsetShift != 0 && offsetShift != 2) return null;
        String firstSource = normalizedRegister(addMatcher.group(2));
        String secondSource = normalizedRegister(addMatcher.group(3));
        if (firstSource.equals(secondSource)) return null;

        // The entry register is the source whose latest definition is the
        // table load; the other source must be defined by ADR.
        int loadIndex = -1;
        String entryRegister = null;
        String baseRegister = null;
        for (String candidate : offsetShift == 0 ? List.of(secondSource, firstSource) : List.of(secondSource)) {
            int writer = latestWriter(instructions, branchIndex - 1, candidate);
            if (writer >= 0 && Set.of("LDRB", "LDRH", "LDRSB", "LDRSH").contains(mnemonic(instructions.get(writer)))) {
                loadIndex = writer;
                entryRegister = candidate;
                baseRegister = candidate.equals(firstSource) ? secondSource : firstSource;
                break;
            }
        }
        if (loadIndex < 0) return null;

        Instruction load = instructions.get(loadIndex);
        String loadMnemonic = mnemonic(load);
        int entrySize = loadMnemonic.endsWith("B") ? 1 : 2;
        boolean signedEntries = loadMnemonic.startsWith("LDRS");
        java.util.regex.Matcher loadMatcher = AARCH64_TABLE_LOAD.matcher(operands(load));
        if (!loadMatcher.matches()) return null;
        // A signed load into a W register sign-extends only to 32 bits; the
        // 64-bit dispatch ADD would then read a zero-extended value.
        if (signedEntries && !loadMatcher.group(1).toLowerCase(Locale.ROOT).startsWith("x")) return null;
        String tableBaseRegister = normalizedRegister(loadMatcher.group(2));
        String indexRegister = normalizedRegister(loadMatcher.group(3));
        boolean wordIndex = loadMatcher.group(3).toLowerCase(Locale.ROOT).startsWith("w");
        String extend = loadMatcher.group(4) == null ? null : loadMatcher.group(4).toUpperCase(Locale.ROOT);
        int indexShift = loadMatcher.group(5) == null ? 0 : Integer.parseInt(loadMatcher.group(5), 16);
        if (wordIndex ? !"UXTW".equals(extend) : "UXTW".equals(extend)) return null;
        if (indexShift != (entrySize == 1 ? 0 : 1)) return null;

        // Only ADR and one CBZ on the entry may sit between load and ADD.
        Address nullTarget = null;
        for (int index = loadIndex + 1; index < branchIndex - 1; index += 1) {
            Instruction instruction = instructions.get(index);
            String name = mnemonic(instruction);
            if (name.equals("ADR")) continue;
            if (name.equals("CBZ") && nullTarget == null) {
                String[] parts = operands(instruction).split(",");
                Address[] flows = instruction.getFlows();
                if (parts.length != 2 || flows.length != 1 ||
                    !normalizedRegister(parts[0]).equals(entryRegister)) return null;
                nullTarget = flows[0];
                continue;
            }
            return null;
        }

        int baseIndex = latestWriter(instructions, branchIndex - 1, baseRegister);
        if (baseIndex < 0 || !mnemonic(instructions.get(baseIndex)).equals("ADR")) return null;
        java.util.regex.Matcher baseMatcher = AARCH64_REGISTER_AND_ADDRESS.matcher(operands(instructions.get(baseIndex)));
        if (!baseMatcher.matches()) return null;
        Address branchBase = addressFromOperand(baseMatcher.group(2));

        int tableAddIndex = latestWriter(instructions, loadIndex, tableBaseRegister);
        if (tableAddIndex < 0 || !mnemonic(instructions.get(tableAddIndex)).equals("ADD")) return null;
        java.util.regex.Matcher tableAddMatcher = AARCH64_ADD_IMMEDIATE.matcher(operands(instructions.get(tableAddIndex)));
        if (!tableAddMatcher.matches() ||
            !normalizedRegister(tableAddMatcher.group(1)).equals(tableBaseRegister) ||
            !normalizedRegister(tableAddMatcher.group(2)).equals(tableBaseRegister)) return null;
        int tablePageIndex = latestWriter(instructions, tableAddIndex, tableBaseRegister);
        if (tablePageIndex < 0 || !mnemonic(instructions.get(tablePageIndex)).equals("ADRP")) return null;
        java.util.regex.Matcher pageMatcher = AARCH64_REGISTER_AND_ADDRESS.matcher(operands(instructions.get(tablePageIndex)));
        if (!pageMatcher.matches() || !normalizedRegister(pageMatcher.group(1)).equals(tableBaseRegister)) return null;
        Address tableAddress = addressFromOperand(pageMatcher.group(2)).add(parseInteger(tableAddMatcher.group(3)));
        if (!currentProgram.getMemory().contains(tableAddress) ||
            (!dataAddresses.isEmpty() && !dataAddresses.contains(tableAddress))) return null;

        // Unsigned guard: CMP Rs, #imm, then B.HI (imm + 1 entries) or
        // B.CS/B.HS (imm entries), with only flag-preserving moves and
        // address arithmetic between the compare and the load.
        int guardIndex = -1;
        for (int index = loadIndex - 1; index >= 0; index -= 1) {
            String name = mnemonic(instructions.get(index));
            if (name.startsWith("B.")) {
                guardIndex = index;
                break;
            }
            if (!AARCH64_FLAG_PRESERVING.contains(name)) return null;
        }
        if (guardIndex < 1) return null;
        Instruction guard = instructions.get(guardIndex);
        String guardMnemonic = mnemonic(guard);
        if (!Set.of("B.HI", "B.CS", "B.HS").contains(guardMnemonic)) return null;
        Address[] guardFlows = guard.getFlows();
        if (guardFlows.length != 1) return null;
        Address defaultTarget = guardFlows[0];
        int compareIndex = -1;
        for (int index = guardIndex - 1; index >= 0; index -= 1) {
            String name = mnemonic(instructions.get(index));
            if (name.equals("CMP")) {
                compareIndex = index;
                break;
            }
            if (!AARCH64_FLAG_PRESERVING.contains(name)) return null;
        }
        if (compareIndex < 0) return null;
        java.util.regex.Matcher compareMatcher = AARCH64_COMPARE_IMMEDIATE.matcher(operands(instructions.get(compareIndex)));
        if (!compareMatcher.matches()) return null;
        String comparedRegister = normalizedRegister(compareMatcher.group(1));
        boolean comparedFullWidth = compareMatcher.group(1).toLowerCase(Locale.ROOT).startsWith("x");
        long compareImmediate = parseInteger(compareMatcher.group(2));
        long entryCountLong = guardMnemonic.equals("B.HI") ? compareImmediate + 1 : compareImmediate;
        if (entryCountLong <= 0 || entryCountLong > 4096) return null;
        int entryCount = (int) entryCountLong;

        // The loaded index must carry the compared value: either the compared
        // register itself, unchanged since CMP, or a MOV copy made after CMP.
        // A W compare bounds only the low 32 bits, so an X index needs a
        // zero-extending W copy; a W index is zero-extended by UXTW.
        int indexWriter = latestWriter(instructions, loadIndex, indexRegister);
        boolean bounded = false;
        if (indexWriter < compareIndex) {
            bounded = indexRegister.equals(comparedRegister) && (wordIndex || comparedFullWidth);
        }
        else if (mnemonic(instructions.get(indexWriter)).equals("MOV")) {
            java.util.regex.Matcher moveMatcher = AARCH64_MOVE_REGISTER.matcher(operands(instructions.get(indexWriter)));
            if (moveMatcher.matches() &&
                normalizedRegister(moveMatcher.group(2)).equals(comparedRegister) &&
                latestWriter(instructions, indexWriter, comparedRegister) < compareIndex) {
                boolean wordCopy = moveMatcher.group(1).toLowerCase(Locale.ROOT).startsWith("w");
                bounded = wordCopy || comparedFullWidth;
            }
        }
        if (!bounded) return null;

        // Every fact above holds only on one straight-line fall-through path
        // with no other entry into the window.
        int windowStart = Math.min(Math.min(tablePageIndex, baseIndex), compareIndex);
        for (int index = windowStart + 1; index <= branchIndex; index += 1) {
            monitor.checkCancelled();
            Instruction previous = instructions.get(index - 1);
            Instruction current = instructions.get(index);
            Address fallThrough = previous.getFallThrough();
            if (fallThrough == null || !fallThrough.equals(current.getAddress())) return null;
            ReferenceIterator incoming = currentProgram.getReferenceManager().getReferencesTo(current.getAddress());
            while (incoming.hasNext()) {
                if (incoming.next().getReferenceType().isFlow()) return null;
            }
        }

        List<RecoveredAArch64Mapping> mappings = new ArrayList<>();
        Set<String> mappedTargets = new HashSet<>();
        for (int tableIndex = 0; tableIndex < entryCount; tableIndex += 1) {
            monitor.checkCancelled();
            Address entry = tableAddress.add((long) tableIndex * entrySize);
            if (!currentProgram.getMemory().contains(entry)) return null;
            long encoded;
            if (entrySize == 1) {
                byte value = currentProgram.getMemory().getByte(entry);
                encoded = signedEntries ? value : value & 0xffL;
            }
            else {
                short value = currentProgram.getMemory().getShort(entry);
                encoded = signedEntries ? value : value & 0xffffL;
            }
            if (encoded == 0 && nullTarget != null) {
                mappings.add(new RecoveredAArch64Mapping(tableIndex, nullTarget, encoded, true));
                continue;
            }
            Address target;
            try {
                target = branchBase.addNoWrap(encoded << offsetShift);
            }
            catch (ghidra.program.model.address.AddressOverflowException overflow) {
                return null;
            }
            String canonicalTarget = canonicalAddress(target);
            if (!recoveredTargetSet.contains(canonicalTarget)) return null;
            mappedTargets.add(canonicalTarget);
            mappings.add(new RecoveredAArch64Mapping(tableIndex, target, encoded, false));
        }
        if (mappedTargets.contains(canonicalAddress(defaultTarget))) return null;
        // Ghidra's recovered destinations must be fully accounted for by the
        // decoded entries, the guard default, and the CBZ null path.
        Set<String> accountedTargets = new HashSet<>(mappedTargets);
        accountedTargets.add(canonicalAddress(defaultTarget));
        if (nullTarget != null) accountedTargets.add(canonicalAddress(nullTarget));
        // Ghidra does not model the CBZ, so it may decode a zero entry as a
        // branch to the base itself. Only a zero entry encodes offset 0, and
        // the CBZ diverts every zero entry, so the BR never reaches the base.
        Address unreachableZeroTarget = null;
        boolean divertedZeroEntry = mappings.stream().anyMatch(mapping -> mapping.nullEntry);
        if (divertedZeroEntry &&
            recoveredTargetSet.contains(canonicalAddress(branchBase)) &&
            !mappedTargets.contains(canonicalAddress(branchBase)) &&
            !branchBase.equals(defaultTarget) &&
            !branchBase.equals(nullTarget)) {
            unreachableZeroTarget = branchBase;
            accountedTargets.add(canonicalAddress(branchBase));
        }
        if (!accountedTargets.containsAll(recoveredTargetSet)) return null;
        int selectorWriter = latestWriter(instructions, compareIndex, comparedRegister);
        return new RecoveredAArch64RelativeTable(
            tableAddress,
            branchBase,
            entrySize,
            selectorWriter < 0 ? null : instructions.get(selectorWriter).getAddress(),
            signedEntries,
            offsetShift,
            guardMnemonic,
            compareImmediate,
            nullTarget,
            unreachableZeroTarget,
            List.copyOf(mappings)
        );
    }

    private static String mnemonic(Instruction instruction) {
        return instruction.getMnemonicString().toUpperCase(Locale.ROOT);
    }

    /** Index of the last instruction before {@code before} that writes {@code register}, or -1. */
    private static int latestWriter(List<Instruction> instructions, int before, String register) {
        for (int index = before - 1; index >= 0; index -= 1) {
            for (Object result : instructions.get(index).getResultObjects()) {
                if (result instanceof Register written &&
                    normalizedRegister(written.getBaseRegister().getName()).equals(register)) {
                    return index;
                }
            }
        }
        return -1;
    }

    private static String operands(Instruction instruction) {
        List<String> values = new ArrayList<>();
        for (int index = 0; index < instruction.getNumOperands(); index += 1) {
            values.add(instruction.getDefaultOperandRepresentation(index));
        }
        return String.join(", ", values);
    }

    private static String normalizedRegister(String value) {
        String register = value.trim().toLowerCase(Locale.ROOT);
        return register.matches("[wx]\\d+") ? "r" + register.substring(1) : register;
    }

    private static long parseInteger(String value) {
        String number = value.toLowerCase(Locale.ROOT);
        return number.startsWith("0x")
            ? Long.parseUnsignedLong(number.substring(2), 16)
            : Long.parseLong(number);
    }

    private Address addressFromOperand(String value) {
        String hex = value.trim().replaceFirst("(?i)^0x", "");
        return currentProgram.getAddressFactory().getDefaultAddressSpace()
            .getAddress(Long.parseUnsignedLong(hex, 16));
    }

    private List<Address> dispatchPathDataReferences(JumpTable jumpTable)
        throws Exception {
        BasicBlockModel model = new BasicBlockModel(currentProgram, false);
        CodeBlock dispatchBlock = model.getFirstCodeBlockContaining(
            jumpTable.getSwitchAddress(),
            monitor
        );
        if (dispatchBlock == null) {
            return List.of();
        }
        List<CodeBlock> blocks = new ArrayList<>();
        blocks.add(dispatchBlock);
        CodeBlockReferenceIterator sources = dispatchBlock.getSources(monitor);
        while (sources.hasNext()) {
            monitor.checkCancelled();
            CodeBlock sourceBlock = sources.next().getSourceBlock();
            if (sourceBlock != null) {
                blocks.add(sourceBlock);
            }
        }
        Set<Address> addresses = new HashSet<>();
        for (CodeBlock block : blocks) {
            InstructionIterator instructions = currentProgram
                .getListing()
                .getInstructions(block, true);
            while (instructions.hasNext()) {
                monitor.checkCancelled();
                Instruction instruction = instructions.next();
                for (
                    Reference reference : currentProgram
                        .getReferenceManager()
                        .getReferencesFrom(instruction.getAddress())
                ) {
                    if (
                        reference.getReferenceType().isData() &&
                        currentProgram
                            .getMemory()
                            .getLoadedAndInitializedAddressSet()
                            .contains(reference.getToAddress())
                    ) {
                        addresses.add(reference.getToAddress());
                    }
                }
            }
        }
        List<Address> ordered = new ArrayList<>(addresses);
        ordered.sort(Address::compareTo);
        return List.copyOf(ordered);
    }

    private static JsonObject inferenceEvidence(
        String kind,
        String source,
        String detail
    ) {
        JsonObject evidence = new JsonObject();
        evidence.addProperty("kind", kind);
        evidence.addProperty("source", source);
        evidence.addProperty("detail", detail);
        return evidence;
    }

    private static String inferenceConfidence(
        String signatureSource,
        boolean typeLocked
    ) {
        if (
            typeLocked ||
            signatureSource.equals("user_defined") ||
            signatureSource.equals("imported")
        ) {
            return "high";
        }
        return signatureSource.equals("analysis") ? "medium" : "low";
    }

    private DecompileResults decompile(Function function) throws Exception {
        if (function.isExternal() || function.getBody().isEmpty()) {
            return null;
        }
        boolean runtimeChanged = runtimeCalls.prepare(function);
        if (swiftErrorCalls.prepare(function) || runtimeChanged) decompiler.flushCache();
        DecompileResults results = decompiler.decompileFunction(
            function,
            0,
            monitor
        );
        if (results.isCancelled()) {
            throw new RequestFailure("decompile_cancelled", "Ghidra decompilation was cancelled");
        }
        if (!results.decompileCompleted()) {
            throw new RequestFailure(
                "decompile_failed",
                "Ghidra decompilation failed: " + diagnosticMessage(results.getErrorMessage())
            );
        }
        return results;
    }

    private static String decompiledText(DecompileResults results) {
        if (results == null) {
            return null;
        }
        DecompiledFunction value = results.getDecompiledFunction();
        return value == null ? null : value.getC();
    }

    private InstructionScan scanInstructions(Function function, int maximum) throws Exception {
        InstructionIterator iterator = currentProgram.getListing().getInstructions(
            function.getBody(),
            true
        );
        List<Instruction> instructions = new ArrayList<>();
        while (iterator.hasNext() && instructions.size() < maximum) {
            monitor.checkCancelled();
            instructions.add(iterator.next());
        }
        return new InstructionScan(List.copyOf(instructions), iterator.hasNext());
    }

    private JsonObject functionObservation(
            JsonElement value,
            List<String> limitations) {
        JsonObject result = new JsonObject();
        result.add("value", value);
        result.add("limitations", GSON.toJsonTree(limitations));
        return result;
    }

    private List<String> noReturnCallLimitations(Iterable<Instruction> instructions)
            throws Exception {
        List<String> limitations = new ArrayList<>();
        for (Instruction instruction : instructions) {
            monitor.checkCancelled();
            if (!instruction.getFlowType().isCall() || !instruction.getFlowType().isTerminal()) {
                continue;
            }
            Address[] destinations = instruction.getFlows();
            StringBuilder limitation = new StringBuilder();
            limitation.append("Ghidra Listing reports a terminal call at ")
                .append(canonicalAddress(instruction.getAddress()));
            if (destinations.length == 0) {
                limitation.append(" with no resolved callee; its no-return basis is unknown.");
            }
            else {
                limitation.append(" to ");
                for (int index = 0; index < destinations.length; index++) {
                    if (index > 0) limitation.append(", ");
                    Address destination = destinations[index];
                    limitation.append(canonicalAddress(destination));
                    Function target = currentProgram.getFunctionManager().getFunctionAt(destination);
                    if (target == null) {
                        limitation.append(" (callee identity unknown)");
                    }
                    else {
                        limitation.append(" ").append(procedureName(target));
                        limitation.append(" (external=").append(target.isExternal());
                        limitation.append(", thunk=").append(target.isThunk());
                        limitation.append(", hasNoReturn=").append(target.hasNoReturn()).append(")");
                    }
                }
                limitation.append("; fallthrough is excluded by Ghidra's flow model.");
                Function target = destinations.length == 1
                    ? currentProgram.getFunctionManager().getFunctionAt(destinations[0])
                    : null;
                if (target != null && target.hasNoReturn()) {
                    limitation.append(" This records Ghidra's FunctionManager flag, not an independent verification that the callee cannot return.");
                }
                else {
                    limitation.append(" The reason for the terminal flow is not established by this observation.");
                }
            }
            limitations.add(limitation.toString());
        }
        return limitations;
    }

    private static String renderAssembly(List<Instruction> instructions) {
        return String.join("\n", renderAssemblyLines(instructions));
    }

    private static List<String> renderAssemblyLines(List<Instruction> instructions) {
        List<String> result = new ArrayList<>();
        for (Instruction instruction : instructions) {
            StringBuilder line = new StringBuilder();
            line.append(canonicalAddress(instruction.getAddress()));
            line.append(": ");
            line.append(instruction.getMnemonicString());
            for (int index = 0; index < instruction.getNumOperands(); index += 1) {
                line.append(index == 0 ? " " : ", ");
                line.append(instruction.getDefaultOperandRepresentation(index));
            }
            result.add(line.toString());
        }
        return result;
    }

    private List<Reference> collectReferences(
            Function function,
            String direction) throws Exception {
        // References can target instruction interiors or originate in embedded
        // data. Use actual body ownership, including an external's exact entry.
        AddressSet scope = new AddressSet(function.getBody());
        scope.add(function.getEntryPoint());
        boolean outgoing = direction.equals("outgoing");
        AddressIterator addresses = outgoing
            ? currentProgram.getReferenceManager().getReferenceSourceIterator(scope, true)
            : currentProgram.getReferenceManager().getReferenceDestinationIterator(scope, true);
        TreeMap<String, Reference> observed = new TreeMap<>();
        while (addresses.hasNext()) {
            monitor.checkCancelled();
            Address address = addresses.next();
            if (outgoing) {
                for (Reference reference : currentProgram.getReferenceManager()
                        .getReferencesFrom(address)) {
                    monitor.checkCancelled();
                    addReference(observed, reference);
                }
            }
            else {
                ReferenceIterator iterator = currentProgram.getReferenceManager()
                    .getReferencesTo(address);
                while (iterator.hasNext()) {
                    monitor.checkCancelled();
                    addReference(observed, iterator.next());
                }
            }
        }
        List<Reference> result = new ArrayList<>(observed.values());
        result.sort(REFERENCE_ORDER);
        return result;
    }

    private static void addReference(TreeMap<String, Reference> observed, Reference reference) {
        if (reference.isEntryPointReference()) {
            return;
        }
        String key = canonicalAddress(reference.getFromAddress()) + "\u0000" +
            canonicalAddress(reference.getToAddress()) + "\u0000" +
            reference.getReferenceType().getName() + "\u0000" +
            reference.getOperandIndex() + "\u0000" +
            reference.isPrimary();
        observed.putIfAbsent(key, reference);
    }

    private JsonArray referenceEdges(List<Reference> references) {
        JsonArray result = new JsonArray();
        for (Reference reference : references) {
            result.add(referenceEdge(reference));
        }
        return result;
    }

    private JsonObject referenceEdge(Reference reference) {
        JsonObject result = new JsonObject();
        result.addProperty("source_address", canonicalAddress(reference.getFromAddress()));
        result.addProperty("target_address", canonicalAddress(reference.getToAddress()));
        Function source = containingFunction(reference.getFromAddress());
        Function target = containingFunction(reference.getToAddress());
        result.add(
            "source_procedure",
            source == null ? JsonNull.INSTANCE : procedureIdentity(source)
        );
        result.add(
            "target_procedure",
            target == null ? JsonNull.INSTANCE : procedureIdentity(target)
        );
        result.add("kind", referenceKind(reference));
        return result;
    }

    private static JsonObject referenceKind(Reference reference) {
        RefType type = reference.getReferenceType();
        JsonObject result = new JsonObject();
        result.addProperty("available", true);
        result.addProperty("provenance", "ghidra-reference-manager");
        result.addProperty("type", type.getName());
        result.addProperty("flow", type.isFlow());
        result.addProperty("call", type.isCall());
        result.addProperty("jump", type.isJump());
        result.addProperty("data", type.isData());
        result.addProperty("read", type.isRead());
        result.addProperty("write", type.isWrite());
        result.addProperty("indirect", type.isIndirect());
        result.addProperty("computed", type.isComputed());
        result.addProperty("conditional", type.isConditional());
        result.addProperty("terminal", type.isTerminal());
        result.addProperty("primary", reference.isPrimary());
        result.addProperty("operand_index", reference.getOperandIndex());
        result.addProperty("external", reference.isExternalReference());
        return result;
    }

    private Function containingFunction(Address address) {
        Function result = currentProgram.getFunctionManager().getFunctionAt(address);
        if (result == null && address.isMemoryAddress()) {
            result = currentProgram.getFunctionManager().getFunctionContaining(address);
        }
        return result;
    }

    private static String procedureName(Function function) {
        Symbol symbol = function.getSymbol();
        return symbol == null ? function.getName() : symbol.getName(true);
    }

    private static JsonObject functionClassification(Function function) {
        JsonObject result = new JsonObject();
        result.addProperty("external", function.isExternal());
        result.addProperty("thunk", function.isThunk());
        Function target = function.isThunk() ? function.getThunkedFunction(false) : null;
        if (target == null) {
            result.add("thunk_target", JsonNull.INSTANCE);
        }
        else {
            result.addProperty("thunk_target", canonicalAddress(target.getEntryPoint()));
        }
        result.addProperty("provenance", "ghidra-function-manager");
        return result;
    }

    private static JsonArray functionLocals(Function function) {
        Variable[] variables = function.getLocalVariables();
        List<Variable> ordered = new ArrayList<>(List.of(variables));
        ordered.sort(
            Comparator.comparing(Variable::getName)
                .thenComparing(variable -> variable.getVariableStorage().toString())
        );
        JsonArray result = new JsonArray();
        for (Variable variable : ordered) {
            JsonObject item = new JsonObject();
            item.addProperty(
                "description",
                variable.getDataType().getDisplayName() + " " + variable.getName() +
                    " @ " + variable.getVariableStorage()
            );
            item.addProperty("provenance", "ghidra-function-database");
            result.add(item);
        }
        return result;
    }

    private JsonArray procedureIdentities(Set<Function> functions) {
        List<Function> ordered = new ArrayList<>(functions);
        ordered.sort(Comparator.comparing(Function::getEntryPoint));
        JsonArray result = new JsonArray();
        for (Function function : ordered) {
            result.add(procedureIdentity(function));
        }
        return result;
    }

    private List<CodeBlock> basicBlocks(Function function) throws Exception {
        BasicBlockModel model = new BasicBlockModel(currentProgram, false);
        CodeBlockIterator iterator = model.getCodeBlocksContaining(function.getBody(), monitor);
        List<CodeBlock> result = new ArrayList<>();
        while (iterator.hasNext()) {
            monitor.checkCancelled();
            result.add(iterator.next());
        }
        result.sort(Comparator.comparing(CodeBlock::getFirstStartAddress));
        return result;
    }

    private JsonArray basicBlockValues(Function function) throws Exception {
        JsonArray result = new JsonArray();
        for (CodeBlock block : basicBlocks(function)) {
            JsonObject item = new JsonObject();
            item.addProperty("start", canonicalAddress(block.getFirstStartAddress()));
            item.addProperty("end", exclusiveAddress(block.getMaxAddress()));
            Set<Address> successors = new HashSet<>();
            CodeBlockReferenceIterator destinations = block.getDestinations(monitor);
            while (destinations.hasNext()) {
                CodeBlockReference destination = destinations.next();
                CodeBlock destinationBlock = destination.getDestinationBlock();
                if (destinationBlock == null) {
                    continue;
                }
                Address address = destinationBlock.getFirstStartAddress();
                if (
                    !destination.getFlowType().isCall() &&
                    function.getBody().contains(address)
                ) {
                    successors.add(address);
                }
            }
            List<Address> ordered = new ArrayList<>(successors);
            ordered.sort(Address::compareTo);
            JsonArray values = new JsonArray();
            for (Address address : ordered) {
                values.add(canonicalAddress(address));
            }
            item.add("successors", values);
            result.add(item);
        }
        return result;
    }

    private static JsonArray comments(List<Instruction> instructions) {
        TreeMap<String, JsonObject> observed = new TreeMap<>();
        for (Instruction instruction : instructions) {
            for (CommentType type : CommentType.values()) {
                String text = instruction.getComment(type);
                if (text == null || text.isEmpty()) {
                    continue;
                }
                String kind = type == CommentType.EOL ? "inline" : "comment";
                JsonObject item = new JsonObject();
                item.addProperty("address", canonicalAddress(instruction.getAddress()));
                item.addProperty("kind", kind);
                item.addProperty("text", text);
                String key = canonicalAddress(instruction.getAddress()) + "\u0000" +
                    kind + "\u0000" + type.name() + "\u0000" + text;
                observed.put(key, item);
                    }
        }
        JsonArray result = new JsonArray();
        observed.values().forEach(result::add);
        return result;
    }

    private JsonArray referencedStrings(List<Reference> references) {
        TreeMap<String, JsonObject> observed = new TreeMap<>();
        for (Reference reference : references) {
            Data data = currentProgram.getListing().getDefinedDataContaining(
                reference.getToAddress()
            );
            if (data == null || !data.hasStringValue()) {
                continue;
            }
            String value = StringDataInstance.getStringDataInstance(data).getStringValue();
            if (value == null) {
                continue;
            }
            JsonObject item = new JsonObject();
            item.addProperty("address", canonicalAddress(data.getAddress()));
            item.addProperty("value", value);
            item.addProperty("source_address", canonicalAddress(reference.getFromAddress()));
            String key = canonicalAddress(data.getAddress()) + "\u0000" + value + "\u0000" +
                canonicalAddress(reference.getFromAddress());
            observed.put(key, item);
            }
        JsonArray result = new JsonArray();
        observed.values().forEach(result::add);
        return result;
    }

    private JsonArray referencedNames(List<Reference> references) {
        TreeMap<String, JsonObject> observed = new TreeMap<>();
        for (Reference reference : references) {
            Symbol symbol = currentProgram.getSymbolTable().getPrimarySymbol(
                reference.getToAddress()
            );
            if (symbol == null) {
                continue;
            }
            JsonObject item = new JsonObject();
            item.addProperty("address", canonicalAddress(reference.getToAddress()));
            item.addProperty("value", symbol.getName(true));
            item.addProperty("source_address", canonicalAddress(reference.getFromAddress()));
            String key = canonicalAddress(reference.getToAddress()) + "\u0000" +
                symbol.getName(true) + "\u0000" + canonicalAddress(reference.getFromAddress());
            observed.put(key, item);
            }
        JsonArray result = new JsonArray();
        observed.values().forEach(result::add);
        return result;
    }

    private static String exclusiveAddress(Address inclusive) {
        Address next = inclusive.next();
        if (next != null && next.getAddressSpace().equals(inclusive.getAddressSpace())) {
            return canonicalAddress(next);
        }
        BigInteger offset = new BigInteger(Long.toUnsignedString(inclusive.getOffset()));
        return canonicalOffset(inclusive.getAddressSpace(), offset.add(BigInteger.ONE));
    }

    private static String diagnosticMessage(String value) {
        if (value == null || value.isBlank()) {
            return "native decompiler returned no detail";
        }
        return value.replaceAll("[\\r\\n]+", " ");
    }

    private JsonArray inventory(
        List<InventoryItem> inventory,
        String factsName) throws Exception {
        JsonArray result = new JsonArray();
        for (InventoryItem item : inventory) {
            monitor.checkCancelled();
            result.add(resultItem(item, factsName));
        }
        return result;
    }

    private static JsonObject resultItem(InventoryItem item, String factsName) {
        JsonObject result = new JsonObject();
        result.addProperty("address", canonicalAddress(item.address));
        result.addProperty("value", item.value);
        if (factsName != null) {
            result.add(factsName, item.facts.deepCopy());
        }
        return result;
    }

    private static JsonObject memoryRegion(MemoryBlock block, String imageBase) {
        JsonObject permissions = new JsonObject();
        permissions.addProperty("available", true);
        permissions.addProperty("source", "ghidra-memory-block");
        JsonObject result = new JsonObject();
        result.addProperty("name", block.getName());
        result.addProperty("start", canonicalAddress(block.getStart()));
        result.addProperty("end", exclusiveEnd(block));
        result.addProperty("readable", block.isRead());
        result.addProperty("writable", block.isWrite());
        result.addProperty("executable", block.isExecute());
        result.add("permissions", permissions);
        result.addProperty("provenance", "ghidra-memory-block");
        result.addProperty("address_space", block.getStart().getAddressSpace().getName());
        result.addProperty("image_base", imageBase);
        result.addProperty("initialized", block.isInitialized());
        result.addProperty("overlay", block.isOverlay());
        return result;
    }

    private static JsonObject procedureIdentity(Function function) {
        JsonObject result = new JsonObject();
        result.addProperty("address", canonicalAddress(function.getEntryPoint()));
        result.addProperty("name", procedureName(function));
        result.add("classification", functionClassification(function));
        result.add("body", functionBody(function));
        return result;
    }

    /** Observe the entire AddressSet; range endpoints are inclusive, not a guessed span. */
    private static JsonObject functionBody(Function function) {
        JsonArray ranges = new JsonArray();
        BigInteger total = BigInteger.ZERO;
        Address first = null;
        Address last = null;
        AddressSpace space = null;
        boolean multipleSpaces = false;
        AddressRangeIterator iterator = function.getBody().getAddressRanges(true);
        while (iterator.hasNext()) {
            AddressRange range = iterator.next();
            Address start = range.getMinAddress();
            Address end = range.getMaxAddress();
            if (start.getAddressSpace().getAddressableUnitSize() != 1) {
                throw new IllegalStateException("Function body byte coverage requires a byte-addressed space");
            }
            JsonObject value = new JsonObject();
            value.addProperty("start", canonicalAddress(start));
            value.addProperty("end", canonicalAddress(end));
            ranges.add(value);
            BigInteger begin = new BigInteger(Long.toUnsignedString(start.getOffset()));
            BigInteger finish = new BigInteger(Long.toUnsignedString(end.getOffset()));
            total = total.add(finish.subtract(begin).add(BigInteger.ONE));
            if (first == null) {
                first = start;
                space = start.getAddressSpace();
            } else if (!space.equals(start.getAddressSpace())) {
                multipleSpaces = true;
            }
            last = end;
        }
        JsonObject result = new JsonObject();
        result.addProperty("available", true);
        result.addProperty("provenance", "ghidra-function-body-address-set");
        result.add("ranges", ranges);
        result.addProperty("total_bytes", safeBodyByteCount(total));
        if (multipleSpaces) {
            result.add("span_bytes", JsonNull.INSTANCE);
        } else {
            BigInteger span = first == null ? BigInteger.ZERO :
                new BigInteger(Long.toUnsignedString(last.getOffset()))
                    .subtract(new BigInteger(Long.toUnsignedString(first.getOffset())))
                    .add(BigInteger.ONE);
            result.addProperty("span_bytes", safeBodyByteCount(span));
        }
        result.addProperty("non_contiguous", ranges.size() > 1);
        result.addProperty("contains_entry", function.getBody().contains(function.getEntryPoint()));
        return result;
    }

    private static long safeBodyByteCount(BigInteger value) {
        if (value.signum() < 0 || value.compareTo(BigInteger.valueOf(9007199254740991L)) > 0) {
            throw new IllegalStateException("Function body byte coverage exceeds exact JSON integer range");
        }
        return value.longValueExact();
    }

    private static String exclusiveEnd(MemoryBlock block) {
        Address next = block.getEnd().next();
        if (next != null && next.getAddressSpace().equals(block.getStart().getAddressSpace())) {
            return canonicalAddress(next);
        }
        BigInteger start = new BigInteger(Long.toUnsignedString(block.getStart().getOffset()));
        return canonicalOffset(
            block.getStart().getAddressSpace(),
            start.add(BigInteger.valueOf(block.getSize()))
        );
    }

    static String canonicalAddress(Address address) {
        return canonicalOffset(
            address.getAddressSpace(),
            new BigInteger(Long.toUnsignedString(address.getOffset()))
        );
    }

    private static String canonicalOffset(AddressSpace space, BigInteger offset) {
        String value = "0x" + offset.toString(16);
        if (space.equals(sessionDefaultAddressSpace)) {
            return value;
        }
        return encodeAddressSpace(space.getName()) + ":" + value;
    }

    private Address requireAddress(JsonObject params, String name) {
        return parseReaAddress(requireString(params, name));
    }

    private static boolean isExplicitReaAddress(String value) {
        if (value.regionMatches(true, 0, "0x", 0, 2) &&
            isHexadecimal(value, 2, value.length()))
            return true;
        int separator = value.toLowerCase(Locale.ROOT).lastIndexOf(":0x");
        if (separator <= 0 || !isHexadecimal(value, separator + 3, value.length()))
            return false;
        // Classify the encoded space iteratively. A repeated regex alternation
        // can exhaust Java's stack on a long ordinary symbol name.
        for (int index = 0; index < separator; index++) {
            char item = value.charAt(index);
            if ((item >= 'A' && item <= 'Z') ||
                (item >= 'a' && item <= 'z') ||
                (item >= '0' && item <= '9') ||
                item == '.' || item == '_' || item == '~' || item == '-')
                continue;
            if (item != '%' || index + 2 >= separator ||
                !isHexadecimal(value, index + 1, index + 3))
                return false;
            index += 2;
        }
        return true;
    }

    private static boolean isHexadecimal(String value, int start, int end) {
        if (start >= end) return false;
        for (int index = start; index < end; index++) {
            char item = value.charAt(index);
            if (!((item >= '0' && item <= '9') ||
                  (item >= 'a' && item <= 'f') ||
                  (item >= 'A' && item <= 'F')))
                return false;
        }
        return true;
    }

    private Address parseReaAddress(String value) {
        Address address = tryParseAddress(value);
        if (address == null) {
            throw new RequestFailure("invalid_request", "Unknown or invalid Ghidra address: " + value);
        }
        return address;
    }

    private Address tryParseAddress(String value) {
        try {
            String spaceName = null;
            String offset = value;
            int separator = value.toLowerCase(Locale.ROOT).lastIndexOf(":0x");
            if (separator >= 0) {
                spaceName = decodeAddressSpace(value.substring(0, separator));
                offset = value.substring(separator + 3);
            }
            else if (value.startsWith("0x") || value.startsWith("0X")) {
                offset = value.substring(2);
            }
            if (!isHexadecimal(offset, 0, offset.length())) {
                return null;
            }
            AddressSpace space = spaceName == null
                ? currentProgram.getAddressFactory().getDefaultAddressSpace()
                : currentProgram.getAddressFactory().getAddressSpace(spaceName);
            if (space == null) return null;
            Address address = space.getAddress(offset);
            BigInteger requestedOffset = new BigInteger(offset, 16);
            BigInteger parsedOffset = new BigInteger(Long.toUnsignedString(address.getOffset()));
            if (!requestedOffset.equals(parsedOffset))
                throw new RequestFailure("invalid_request",
                    "Ghidra address offset cannot be represented without truncation in space " +
                    space.getName() + ": requested " + value + ", parsed " + canonicalAddress(address));
            return address;
        }
        catch (RequestFailure failure) { throw failure; }
        catch (Exception exception) {
            return null;
        }
    }

    private static String encodeAddressSpace(String value) {
        StringBuilder result = new StringBuilder();
        for (byte item : value.getBytes(StandardCharsets.UTF_8)) {
            int unsigned = Byte.toUnsignedInt(item);
            if ((unsigned >= 'A' && unsigned <= 'Z') ||
                (unsigned >= 'a' && unsigned <= 'z') ||
                (unsigned >= '0' && unsigned <= '9') ||
                unsigned == '.' || unsigned == '_' || unsigned == '~' || unsigned == '-') {
                result.append((char) unsigned);
            }
            else {
                result.append('%');
                result.append(Character.toUpperCase(Character.forDigit(unsigned >>> 4, 16)));
                result.append(Character.toUpperCase(Character.forDigit(unsigned & 0xf, 16)));
            }
        }
        return result.toString();
    }

    private static String decodeAddressSpace(String value) {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        for (int index = 0; index < value.length();) {
            char item = value.charAt(index);
            if (item == '%') {
                if (index + 2 >= value.length()) {
                    throw new RequestFailure("invalid_request", "Address space encoding is invalid");
                }
                int high = Character.digit(value.charAt(index + 1), 16);
                int low = Character.digit(value.charAt(index + 2), 16);
                if (high < 0 || low < 0) {
                    throw new RequestFailure("invalid_request", "Address space encoding is invalid");
                }
                bytes.write((high << 4) | low);
                index += 3;
            }
            else if ((item >= 'A' && item <= 'Z') ||
                     (item >= 'a' && item <= 'z') ||
                     (item >= '0' && item <= '9') ||
                     item == '.' || item == '_' || item == '~' || item == '-') {
                bytes.write((byte) item);
                index += 1;
            }
            else {
                throw new RequestFailure("invalid_request", "Address space encoding is invalid");
            }
        }
        return bytes.toString(StandardCharsets.UTF_8);
    }

    private static String normalizedSymbolType(Symbol symbol) {
        String value = symbol.getSymbolType().toString()
            .toLowerCase(Locale.ROOT)
            .replaceAll("[^a-z0-9]+", "_")
            .replaceAll("^_+|_+$", "");
        return value.isEmpty() ? "unknown" : value;
    }

    private static String normalizedSource(SourceType source) {
        return source.name().toLowerCase(Locale.ROOT);
    }

    private static ValueMatcher literalMatcher(String pattern, boolean caseSensitive) {
        String needle = caseSensitive ? pattern : pattern.toLowerCase(Locale.ROOT);
        return value -> {
            String candidate = caseSensitive ? value : value.toLowerCase(Locale.ROOT);
            return candidate.contains(needle);
        };
    }

    private static ValueMatcher regexMatcher(String expression, boolean caseSensitive) {
        Pattern pattern;
        try {
            pattern = Pattern.compile(
                expression,
                caseSensitive ? 0 : Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE
            );
        }
        catch (PatternSyntaxException exception) {
            // Java wraps compiler stack exhaustion in PatternSyntaxException
            // without retaining its cause. This producer reason is not bad syntax.
            if (exception.getDescription().equals("Stack overflow during pattern compilation"))
                throw regexStackExhausted(expression, "compiling");
            throw new RequestFailure("invalid_request", "Invalid regex pattern " + expression + ": " + exception.getDescription() + " at index " + exception.getIndex());
        }
        catch (StackOverflowError exhausted) {
            throw regexStackExhausted(expression, "compiling");
        }
        return value -> {
            try {
                return pattern.matcher(value).find();
            }
            catch (StackOverflowError exhausted) {
                throw regexStackExhausted(expression, "matching");
            }
        };
    }

    private static RequestFailure regexStackExhausted(String expression, String stage) {
        return new RequestFailure("regex_stack_exhausted",
            "Ghidra's Java regex engine exhausted its stack while " + stage +
            " pattern " + expression + ". Use literal mode or simplify the regex; the session remains usable.");
    }

    private static SessionDescriptor readDescriptor(Path path) throws IOException {
        if (!Files.isRegularFile(path, LinkOption.NOFOLLOW_LINKS)) {
            throw new IllegalArgumentException("REA+ session descriptor is invalid");
        }
        JsonElement parsed = JsonParser.parseString(Files.readString(path, StandardCharsets.UTF_8));
        Set<String> keys = new HashSet<>(DESCRIPTOR_KEYS);
        if (parsed.isJsonObject() && parsed.getAsJsonObject().has("analysis_extensions"))
            keys.add("analysis_extensions");
        if (parsed.isJsonObject() && parsed.getAsJsonObject().has("analysis_timeout_seconds"))
            keys.add("analysis_timeout_seconds");
        if (parsed.isJsonObject() && parsed.getAsJsonObject().has("existing_project"))
            keys.add("existing_project");
        if (parsed.isJsonObject() && parsed.getAsJsonObject().has("checkpoint_enabled")) keys.add("checkpoint_enabled");
        if (parsed.isJsonObject() && parsed.getAsJsonObject().has("restored_analysis_complete")) keys.add("restored_analysis_complete");
        JsonObject object = requireObject(parsed, keys);
        for (String key : List.of("checkpoint_enabled", "restored_analysis_complete"))
            if (object.has(key) && (!object.get(key).isJsonPrimitive() || !object.get(key).getAsJsonPrimitive().isBoolean()))
                throw new IllegalArgumentException("Checkpoint descriptor state must be boolean");
        if (object.has("checkpoint_enabled") && !object.get("checkpoint_enabled").getAsBoolean())
            throw new IllegalArgumentException("Checkpoint mode must be true when present");
        if (object.has("restored_analysis_complete") && !object.has("checkpoint_enabled"))
            throw new IllegalArgumentException("Restored analysis state requires checkpoint mode");
        if (object.has("existing_project") && (!object.get("existing_project").isJsonPrimitive() ||
            !object.get("existing_project").getAsJsonPrimitive().isBoolean() || !object.get("existing_project").getAsBoolean()))
            throw new IllegalArgumentException("Existing-project mode must be true when present");
        Integer analysisTimeoutSeconds = object.has("analysis_timeout_seconds")
            ? requireInteger(object, "analysis_timeout_seconds") : null;
        if (analysisTimeoutSeconds != null && (analysisTimeoutSeconds <= 0 || analysisTimeoutSeconds > 2147483))
            throw new IllegalArgumentException("Analysis timeout must fit the supported signed millisecond conversion");
        return new SessionDescriptor(
            requireString(object, "transport"),
            requireString(object, "endpoint_path"),
            requireString(object, "token"),
            requireString(object, "run_id"),
            requireSha256(object, "target_sha256"),
            requireString(object, "provider_version"),
            requireString(object, "profile_digest"),
            object.has("existing_project"),
            object.has("checkpoint_enabled"),
            object.has("restored_analysis_complete") ? object.get("restored_analysis_complete").getAsBoolean() : null,
            analysisTimeoutSeconds,
            object.has("analysis_extensions") ? object.getAsJsonArray("analysis_extensions") : new JsonArray()
        );
    }

    private static Request parseRequest(String line, String expectedToken) {
        JsonObject object = requireObject(JsonParser.parseString(line), REQUEST_KEYS);
        int id = requireInteger(object, "id");
        if (id <= 0 || !constantTimeEquals(requireString(object, "token"), expectedToken)) {
            throw new IllegalArgumentException("Bridge request authentication failed");
        }
        JsonElement params = object.get("params");
        if (params == null || !params.isJsonObject()) {
            throw new IllegalArgumentException("Bridge request parameters are invalid");
        }
        return new Request(id, requireString(object, "method"), params.getAsJsonObject());
    }

    private static JsonObject requireObject(JsonElement element, Set<String> keys) {
        if (!element.isJsonObject()) {
            throw new IllegalArgumentException("JSON object required");
        }
        JsonObject object = element.getAsJsonObject();
        if (!object.keySet().equals(keys)) {
            throw new IllegalArgumentException("JSON object fields are invalid");
        }
        return object;
    }

    private static void requireKeys(JsonObject object, Set<String> keys) {
        if (!object.keySet().equals(keys)) {
            throw new RequestFailure("invalid_request", "Bridge request fields are invalid");
        }
    }

    private void requireDocument(JsonObject params) {
        String document = optionalString(params, "document");
        if (document != null && !document.equals(currentProgram.getName())) {
            throw new RequestFailure("not_found", "Unknown Ghidra Program identity: " + document + "; active program: " + currentProgram.getName());
        }
    }

    private static String optionalString(JsonObject object, String name) {
        JsonElement value = object.get(name);
        if (value == null || value.isJsonNull()) {
            return null;
        }
        if (!value.isJsonPrimitive() || !value.getAsJsonPrimitive().isString()) {
            throw new RequestFailure("invalid_request", name + " must be a string or null");
        }
        String result = value.getAsString();
        if (result.isEmpty()) {
            throw new RequestFailure("invalid_request", name + " cannot be empty");
        }
        return result;
    }

    private static String requireString(JsonObject object, String name) {
        JsonElement value = object.get(name);
        if (value == null || !value.isJsonPrimitive() || !value.getAsJsonPrimitive().isString()) {
            throw new RequestFailure("invalid_request", name + " must be a string");
        }
        String result = value.getAsString();
        if (result.isEmpty()) {
            throw new RequestFailure("invalid_request", name + " cannot be empty");
        }
        return result;
    }

    private static String requireSha256(JsonObject object, String name) {
        String value = requireString(object, name);
        if (!value.matches("[a-f0-9]{64}")) {
            throw new IllegalArgumentException(name + " must be lowercase SHA-256");
        }
        return value;
    }

    private static int requireInteger(JsonObject object, String name) {
        JsonElement value = object.get(name);
        if (value == null || !value.isJsonPrimitive() || !value.getAsJsonPrimitive().isNumber()) {
            throw new IllegalArgumentException("JSON integer required");
        }
        int result = value.getAsInt();
        if (value.getAsDouble() != result) {
            throw new IllegalArgumentException("JSON integer required");
        }
        return result;
    }

    private static int requireBoundedInteger(
            JsonObject object,
            String name,
            int minimum,
            int maximum) {
        try {
            int value = requireInteger(object, name);
            if (value < minimum || value > maximum) {
                throw new RequestFailure(
                    "invalid_request",
                    name + " is outside its supported range"
                );
            }
            return value;
        }
        catch (IllegalArgumentException exception) {
            throw new RequestFailure("invalid_request", name + " must be an integer");
        }
    }

    private static boolean requireBoolean(JsonObject object, String name) {
        JsonElement value = object.get(name);
        if (value == null || !value.isJsonPrimitive() || !value.getAsJsonPrimitive().isBoolean()) {
            throw new RequestFailure("invalid_request", name + " must be a boolean");
        }
        return value.getAsBoolean();
    }

    private static boolean constantTimeEquals(String provided, String expected) {
        return MessageDigest.isEqual(
            provided.getBytes(StandardCharsets.UTF_8),
            expected.getBytes(StandardCharsets.UTF_8)
        );
    }

    private static void writeSuccess(BufferedWriter writer, int id, JsonElement result)
            throws IOException {
        JsonObject response = new JsonObject();
        response.addProperty("id", id);
        response.addProperty("ok", true);
        response.add("result", result);
        writeResponse(writer, response);
    }

    private static void writeFailure(
            BufferedWriter writer,
            int id,
            String code,
            String message) throws IOException {
        JsonObject error = new JsonObject();
        error.addProperty("code", code);
        error.addProperty("message", message);
        JsonObject response = new JsonObject();
        response.addProperty("id", id);
        response.addProperty("ok", false);
        response.add("error", error);
        writeResponse(writer, response);
    }

    private static void writeResponse(BufferedWriter writer, JsonObject response) throws IOException {
        String encoded = GSON.toJson(response);
        // Gson leaves UTF-16 surrogates literal. Escape them in JSON so even
        // diagnostics quoting ill-formed caller text remain lossless UTF-8.
        int start = 0;
        for (int index = 0; index < encoded.length(); index++) {
            if (!Character.isSurrogate(encoded.charAt(index))) continue;
            writer.write(encoded, start, index - start);
            writer.write("\\u" + Integer.toHexString(encoded.charAt(index)));
            start = index + 1;
        }
        writer.write(encoded, start, encoded.length() - start);
        writer.newLine();
        writer.flush();
    }

    private static String safeMessage(Exception exception) {
        String message = exception.getMessage();
        return message == null || message.isBlank() ? "operation failed" : message;
    }

    private interface ValueMatcher {
        boolean matches(String value);
    }

    private static final Comparator<InventoryItem> INVENTORY_ORDER =
        Comparator.comparing(InventoryItem::address)
            .thenComparing(InventoryItem::value)
            .thenComparing(item -> GSON.toJson(item.facts));
    private static final Comparator<Reference> REFERENCE_ORDER =
        Comparator.comparing(Reference::getFromAddress)
            .thenComparing(Reference::getToAddress)
            .thenComparing(reference -> reference.getReferenceType().getName())
            .thenComparingInt(Reference::getOperandIndex)
            .thenComparing(Reference::isPrimary);

    private record InventoryItem(Address address, String value, JsonObject facts) {}
    private record AddressNameRequest(String inputAddress, Address address, String name) {}
    private record FunctionEntry(Function function, InventoryItem item) {}
    private record FunctionAnalysisObservation(JsonObject dossier, List<String> limitations) {}
    private record InstructionScan(List<Instruction> instructions, boolean truncated) {}
    private record SessionDescriptor(
        String transport,
        String endpointPath,
        String token,
        String runId,
        String targetSha256,
        String providerVersion,
        String profileDigest,
        boolean existingProject,
        boolean checkpointEnabled,
        Boolean restoredAnalysisComplete,
        Integer analysisTimeoutSeconds,
        JsonArray analysisExtensions
    ) {}
    private record Request(int id, String method, JsonObject params) {}

    private static final class RequestFailure extends RuntimeException {
        private final String code;

        RequestFailure(String code, String message) {
            super(message);
            this.code = code;
        }
    }

}
