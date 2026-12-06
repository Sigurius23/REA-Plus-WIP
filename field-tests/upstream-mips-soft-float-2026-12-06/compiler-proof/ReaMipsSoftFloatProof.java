import ghidra.app.script.GhidraScript;
import ghidra.program.database.ProgramDB;
import ghidra.program.model.lang.*;
import ghidra.program.model.data.*;
import ghidra.program.model.listing.*;
import ghidra.program.model.pcode.Varnode;
import ghidra.program.util.DefaultLanguageService;
import com.google.gson.*;
import java.nio.file.*;
import java.util.*;

/** Inert compiler storage-model observation. Supplied formal types are not prototype recovery. */
public class ReaMipsSoftFloatProof extends GhidraScript {
    private static final DataType I = IntegerDataType.dataType;
    private static final DataType L = LongLongDataType.dataType;
    private static final DataType F = FloatDataType.dataType;
    private static final DataType D = DoubleDataType.dataType;
    private static final DataType V = VoidDataType.dataType;

    private JsonObject storage(Program program, VariableStorage storage) {
        JsonObject item = new JsonObject();
        item.addProperty("storage", storage.toString());
        item.addProperty("void_storage", storage.isVoidStorage());
        item.addProperty("unassigned_storage", storage.isUnassignedStorage());
        item.addProperty("bad_storage", storage.isBadStorage());
        item.addProperty("bytes", storage.size());
        JsonArray registers = new JsonArray();
        if (storage.getRegisters() != null) {
            for (Register register : storage.getRegisters()) registers.add(register.getName());
        }
        item.add("registers", storage.getRegisters() == null ? JsonNull.INSTANCE : registers);
        JsonArray pieces = new JsonArray();
        for (Varnode vn : storage.getVarnodes()) {
            JsonObject piece = new JsonObject();
            piece.addProperty("space", vn.getAddress().getAddressSpace().getName());
            piece.addProperty("offset", Long.toUnsignedString(vn.getOffset(), 16));
            piece.addProperty("bytes", vn.getSize());
            Register reg = program.getRegister(vn.getAddress(), vn.getSize());
            piece.addProperty("register", reg == null ? null : reg.getName());
            if (reg != null) piece.addProperty("storage_memory_byte_offset", storage.getRegisterOffset(reg));
            pieces.add(piece);
        }
        item.add("varnodes_in_api_order", pieces);
        return item;
    }

    private JsonObject locations(Program program) throws Exception {
        CompilerSpec compiler = program.getCompilerSpec();
        PrototypeModel model = compiler.getDefaultCallingConvention();
        JsonObject result = new JsonObject();
        result.addProperty("language_id", program.getLanguageID().getIdAsString());
        result.addProperty("big_endian", program.getLanguage().isBigEndian());
        result.addProperty("compiler_spec_id", compiler.getCompilerSpecID().getIdAsString());
        result.addProperty("prototype", model.getName());
        result.addProperty("pointer_bytes", program.getDefaultPointerSize());
        var cases = new LinkedHashMap<String, DataType[]>();
        cases.put("float_return_and_two_args", new DataType[]{F,F,F});
        cases.put("double_return_and_two_args", new DataType[]{D,D,D});
        cases.put("int64_return_and_two_args", new DataType[]{L,L,L});
        cases.put("double_after_one_int", new DataType[]{D,I,D});
        cases.put("int64_after_one_int", new DataType[]{L,I,L});
        cases.put("double_after_three_ints", new DataType[]{D,I,I,I,D});
        cases.put("int64_after_three_ints", new DataType[]{L,I,I,I,L});
        cases.put("fifth_integer", new DataType[]{I,I,I,I,I,I});
        cases.put("float_then_double", new DataType[]{D,F,D});
        cases.put("double_after_five_ints", new DataType[]{V,I,I,I,I,I,D});
        // A 3-byte aggregate exercises the BE-specific reverse-justification rule.
        StructureDataType three = new StructureDataType("three_bytes", 0);
        three.add(new ArrayDataType(ByteDataType.dataType, 3, 1), "bytes", null);
        cases.put("three_byte_aggregate", new DataType[]{V,three});
        JsonObject observed = new JsonObject();
        for (var entry : cases.entrySet()) {
            JsonArray values = new JsonArray();
            for (VariableStorage store : model.getStorageLocations(program, entry.getValue(), false))
                values.add(storage(program, store));
            observed.add(entry.getKey(), values);
        }
        result.add("locations", observed);
        JsonObject variadic = new JsonObject();
        for (var entry : Map.of(
                "double_after_one_fixed_int", new DataType[]{V,I,D},
                "double_after_three_fixed_ints", new DataType[]{V,I,I,I,D},
                "fixed_float_then_optional_double", new DataType[]{V,F,D}).entrySet()) {
            PrototypePieces proto = new PrototypePieces(model, entry.getValue(), null);
            proto.firstVarArgSlot = entry.getKey().contains("three") ? 3 : 1;
            ArrayList<ParameterPieces> assigned = new ArrayList<>();
            model.assignParameterStorage(proto, program.getDataTypeManager(), assigned, false);
            JsonArray values = new JsonArray();
            for (ParameterPieces piece : assigned) values.add(storage(program, piece.getVariableStorage(program)));
            variadic.add(entry.getKey(), values);
        }
        result.add("variadic_locations", variadic);
        return result;
    }

    public void run() throws Exception {
        if (getScriptArgs().length != 1) throw new IllegalArgumentException("One owned output path required");
        JsonObject result = new JsonObject();
        result.addProperty("scope", "Independent ProgramDB contexts; compiler storage model only; supplied types; no prototype recovery or target execution");
        JsonObject contexts = new JsonObject();
        var languageService = DefaultLanguageService.getLanguageService();
        for (String endian : new String[]{"LE","BE"}) {
            for (boolean custom : new boolean[]{true,false}) {
                String languageId = "MIPS:"+endian+":32:"+(custom?"REA-o32-soft":"default");
                String compilerId = custom ? "rea-o32-soft" : "default";
                Language language = languageService.getLanguage(new LanguageID(languageId));
                CompilerSpec compiler = language.getCompilerSpecByID(new CompilerSpecID(compilerId));
                ProgramDB program = new ProgramDB("REA-owned-model-"+endian+"-"+custom, language, compiler, this);
                try { contexts.add(endian+(custom?"_private":"_stock"), locations(program)); }
                finally { program.release(this); }
            }
        }
        result.add("contexts", contexts);
        Files.writeString(Path.of(getScriptArgs()[0]), new GsonBuilder().serializeNulls().setPrettyPrinting().create().toJson(result)+"\n");
        println("REA_MIPS_SOFT_FLOAT_MODEL_OBSERVED");
    }
}
