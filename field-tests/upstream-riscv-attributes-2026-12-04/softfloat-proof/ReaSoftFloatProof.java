import ghidra.program.database.ProgramDB;
import ghidra.app.script.GhidraScript;
import ghidra.program.model.lang.*;
import ghidra.program.model.data.*;
import ghidra.program.model.listing.*;
import ghidra.program.util.DefaultLanguageService;
import com.google.gson.*;
import java.nio.file.*;
import java.util.*;

/** Inert compiler-model observation only: the carrier's original prototypes are unknown. */
public class ReaSoftFloatProof extends GhidraScript {
    private JsonObject locations(Program program, CompilerSpec compiler) throws Exception {
        JsonObject result = new JsonObject();
        PrototypeModel model = compiler.getDefaultCallingConvention();
        result.addProperty("compiler_spec_id", compiler.getCompilerSpecID().getIdAsString());
        result.addProperty("prototype", model.getName());
        var cases = new LinkedHashMap<String, DataType[]>();
        cases.put("float_return_and_two_args", new DataType[]{ FloatDataType.dataType, FloatDataType.dataType, FloatDataType.dataType });
        cases.put("double_return_and_two_args", new DataType[]{ DoubleDataType.dataType, DoubleDataType.dataType, DoubleDataType.dataType });
        cases.put("int64_return_and_two_args", new DataType[]{ LongLongDataType.dataType, LongLongDataType.dataType, LongLongDataType.dataType });
        DataType[] stackCase = new DataType[10]; stackCase[0] = VoidDataType.dataType;
        Arrays.fill(stackCase, 1, 9, IntegerDataType.dataType); stackCase[9] = DoubleDataType.dataType;
        cases.put("double_after_eight_integer_args", stackCase);
        JsonObject observed = new JsonObject();
        for (var entry : cases.entrySet()) {
            JsonArray values = new JsonArray();
            for (VariableStorage storage : model.getStorageLocations(program, entry.getValue(), false)) {
                JsonObject item = new JsonObject(); item.addProperty("storage", storage.toString());
                JsonArray regs = new JsonArray();
                var registers = storage.getRegisters();
                if (registers != null) for (Register register : registers) regs.add(register.getName());
                item.add("registers", registers == null ? JsonNull.INSTANCE : regs);
                item.addProperty("void_storage", storage.isVoidStorage());
                item.addProperty("unassigned_storage", storage.isUnassignedStorage()); item.addProperty("bytes", storage.size()); values.add(item);
            }
            observed.add(entry.getKey(), values);
        }
        result.add("locations", observed); return result;
    }
    public void run() throws Exception {
        if (getScriptArgs().length != 1) throw new IllegalArgumentException("One owned output path required");
        JsonObject result = new JsonObject();
        result.addProperty("language_id", currentProgram.getLanguageID().getIdAsString());
        result.addProperty("executable_format", currentProgram.getExecutableFormat());
        result.addProperty("image_base", currentProgram.getImageBase().toString());
        result.add("private_integer_model", locations(currentProgram, currentProgram.getCompilerSpec()));
        Language stock = DefaultLanguageService.getLanguageService().getLanguage(new LanguageID("RISCV:LE:32:default"));
        CompilerSpec stockCompiler = stock.getCompilerSpecByID(new CompilerSpecID("gcc"));
        ProgramDB stockProgram = new ProgramDB("REA-stock-compiler-model", stock, stockCompiler, this);
        try { result.add("stock_double_float_model", locations(stockProgram, stockCompiler)); }
        finally { stockProgram.release(this); }
        Files.writeString(Path.of(getScriptArgs()[0]), new GsonBuilder().serializeNulls().setPrettyPrinting().create().toJson(result)+"\n");
        println("REA_RV32_SOFT_FLOAT_MODEL_OBSERVED");
    }
}
