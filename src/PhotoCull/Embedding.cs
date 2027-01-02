using System.Runtime.InteropServices;
using Microsoft.ML.OnnxRuntime;
using Microsoft.ML.OnnxRuntime.Tensors;

namespace PhotoCull;

internal sealed class Embedding : IDisposable
{
    readonly byte[] bytes;
    InferenceSession? session;
    IntelNpu? npu;
    public string Device { get; private set; }="CPU";

    public Embedding(string target)
    {
        bytes=Analysis.Model("MobileNetV2");
        if(target is "npu" or "auto"){
            try { npu=new IntelNpu(bytes);Device="Intel NPU";return; }
            catch(Exception ex) when(ex is not OutOfMemoryException){}
        }
        if(target is "gpu" or "auto"){
            try { session=Open(true);Device="DirectML";return; }
            catch(Exception ex) when(ex is not OutOfMemoryException){}
        }
        session=Open(false);
    }

    InferenceSession Open(bool gpu)
    {
        using var options=new SessionOptions {IntraOpNumThreads=Analysis.CpuThreads,InterOpNumThreads=1};
        if(gpu){
            options.EnableMemoryPattern=false;
            options.ExecutionMode=ExecutionMode.ORT_SEQUENTIAL;
            options.AppendExecutionProvider_DML(0);
        }
        return new InferenceSession(bytes,options);
    }

    public float[] Predict(DenseTensor<float> input)
    {
        try {
            if(npu!=null)return npu.Predict(input.Buffer.ToArray());
            var tensor=NamedOnnxValue.CreateFromTensor(session!.InputMetadata.Keys.First(),input);
            using var prediction=session.Run([tensor]);
            var vector=prediction.First().AsTensor<float>();
            return vector.ToArray();
        } catch(Exception ex) when(Device!="CPU"&&ex is not OutOfMemoryException){
            Dispose();npu=null;Device="CPU";session=Open(false);
            return Predict(input);
        }
    }
    public void Dispose(){session?.Dispose();npu?.Dispose();}
}

// OpenVINO C API. Only the fixed-shape MobileNet grouping model targets Intel NPU.
internal sealed class IntelNpu : IDisposable
{
    const string Lib="openvino_c";
    [DllImport(Lib)] static extern int ov_core_create(out nint core);
    [DllImport(Lib)] static extern int ov_core_read_model_from_memory_buffer(nint core,byte[] buffer,nuint size,nint weights,out nint model);
    [DllImport(Lib)] static extern int ov_core_compile_model(nint core,nint model,string device,nuint count,out nint compiled);
    [DllImport(Lib,EntryPoint="ov_core_compile_model")]
    static extern int ov_core_compile_model_cache(nint core,nint model,string device,nuint count,out nint compiled,
        [MarshalAs(UnmanagedType.LPUTF8Str)] string key,[MarshalAs(UnmanagedType.LPUTF8Str)] string value);
    [DllImport(Lib)] static extern int ov_compiled_model_create_infer_request(nint compiled,out nint request);
    [DllImport(Lib)] static extern int ov_infer_request_get_input_tensor(nint request,out nint tensor);
    [DllImport(Lib)] static extern int ov_infer_request_get_output_tensor(nint request,out nint tensor);
    [DllImport(Lib)] static extern int ov_infer_request_infer(nint request);
    [DllImport(Lib)] static extern int ov_tensor_data(nint tensor,out nint data);
    [DllImport(Lib)] static extern int ov_tensor_get_byte_size(nint tensor,out nuint size);
    [DllImport(Lib)] static extern void ov_tensor_free(nint tensor);
    [DllImport(Lib)] static extern void ov_infer_request_free(nint request);
    [DllImport(Lib)] static extern void ov_compiled_model_free(nint compiled);
    [DllImport(Lib)] static extern void ov_model_free(nint model);
    [DllImport(Lib)] static extern void ov_core_free(nint core);
    nint core,model,compiled,request,input,output;
    static void Check(int status){if(status!=0)throw new InvalidOperationException("OpenVINO "+status);}

    public IntelNpu(byte[] bytes)
    {
        try {
            Check(ov_core_create(out core));
            Check(ov_core_read_model_from_memory_buffer(core,bytes,(nuint)bytes.Length,0,out model));
            string cacheDir=Path.Combine(Pictures.Home,"NpuCache");
            int status=-1;
            try {
                Directory.CreateDirectory(cacheDir);
                status=ov_core_compile_model_cache(core,model,"NPU",2,out compiled,"CACHE_DIR",cacheDir);
            } catch(Exception ex) when(ex is IOException or UnauthorizedAccessException) {}
            if(status!=0){
                compiled=0;
                Check(ov_core_compile_model(core,model,"NPU",0,out compiled));
            }
            Check(ov_compiled_model_create_infer_request(compiled,out request));
            Check(ov_infer_request_get_input_tensor(request,out input));
            Check(ov_infer_request_get_output_tensor(request,out output));
        } catch {Dispose();throw;}
    }
    public float[] Predict(float[] values)
    {
        Check(ov_tensor_get_byte_size(input,out var size));
        if(size!=(nuint)values.Length*4)throw new InvalidDataException();
        Check(ov_tensor_data(input,out var data));
        Marshal.Copy(values,0,data,values.Length);
        Check(ov_infer_request_infer(request));
        Check(ov_tensor_get_byte_size(output,out size));
        if(size!=4000)throw new InvalidDataException();
        Check(ov_tensor_data(output,out data));
        var result=new float[1000];Marshal.Copy(data,result,0,result.Length);
        return result;
    }
    public void Dispose()
    {
        if(output!=0)ov_tensor_free(output);
        if(input!=0)ov_tensor_free(input);
        if(request!=0)ov_infer_request_free(request);
        if(compiled!=0)ov_compiled_model_free(compiled);
        if(model!=0)ov_model_free(model);
        if(core!=0)ov_core_free(core);
        input=output=request=compiled=model=core=0;
    }
}
