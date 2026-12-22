// Uses the JDK compiler parser for Android-only code and runs the platform-independent invite parser.
import com.sun.source.util.JavacTask;
import java.util.*;
import java.io.*;
import javax.tools.*;
import studio.nexa.companion.Signal;
public class JavaCheck {
  public static void main(String[] args) throws Exception {
    JavaCompiler compiler=ToolProvider.getSystemJavaCompiler();
    var diagnostics=new DiagnosticCollector<JavaFileObject>();
    try(var files=compiler.getStandardFileManager(diagnostics,null,null)){
      var task=(JavacTask)compiler.getTask(null,files,diagnostics,List.of("-proc:none"),null,files.getJavaFileObjects(args));
      task.parse();
      for(var d:diagnostics.getDiagnostics()) if(d.getKind()==Diagnostic.Kind.ERROR)throw new AssertionError(d);
      System.out.println("Parsed "+args.length+" Android Java source files. No Android SDK type check.");
    }
    String url="http://192.168.1.8:42420/phone#"+"c".repeat(40);
    if(!new Signal(url).base.equals("http://192.168.1.8:42420"))throw new AssertionError();
    for(String ip:List.of("192.168.01.2","127.0.0.1","172.15.1.1","10.31.4.567","10.10.9.7@host","8.8.8.8")){
      try{new Signal(url.replace("192.168.1.8",ip));throw new AssertionError(ip);}catch(IllegalArgumentException expected){}
    }
    for(String input:List.of(url+"x",url.replace("42420","99999"),url.replace("phone","host"))){
      try{new Signal(input);throw new AssertionError(input);}catch(IllegalArgumentException expected){}
    }
    try{Signal.post(new Signal(url).base,"host","{}");throw new AssertionError("host must not be callable");}catch(IOException expected){}
    System.out.println("Java invite restrictions and signaling allowlist passed.");
  }
}
