package studio.nexa.companion;

import android.app.*;
import android.content.*;
import android.content.pm.*;
import android.content.res.Configuration;
import android.database.Cursor;
import android.media.projection.MediaProjectionManager;
import android.net.Uri;
import android.os.*;
import android.provider.*;
import android.util.Base64;
import android.view.*;
import android.webkit.*;
import android.widget.Toast;
import androidx.core.content.FileProvider;
import com.google.zxing.integration.android.IntentIntegrator;
import com.google.zxing.integration.android.IntentResult;
import org.json.JSONObject;
import java.io.*;
import java.lang.ref.WeakReference;
import java.util.*;

public class MainActivity extends Activity {
    static volatile WeakReference<MainActivity> current=new WeakReference<>(null);
    static final String ORIGIN="https://nexa.invalid";
    private String providerAuthority(){return getPackageName()+".files";}
    static final int PICK=11, SNAP=12, CAST=13, CAM_PERMISSION=14, NOTIFY_PERMISSION=15;
    WebView web;
    private volatile String invite="", shareText="", shareName="";
    private volatile Uri incoming;
    private volatile boolean online, titles;
    private Uri photo;
    private ValueCallback<Uri[]> picker;
    private SharedPreferences prefs;
    private Runnable afterPermission;
    private final Device bridge=new Device();

    @Override public void onCreate(Bundle state){
        super.onCreate(state);
        current=new WeakReference<>(this);
        prefs=getSharedPreferences("nexa",MODE_PRIVATE);
        File photos=new File(getCacheDir(),"photos");
        if(photos.isDirectory()){File[] old=photos.listFiles();if(old!=null)for(File f:old)f.delete();}
        readShare(getIntent());
        web=new WebView(this);
        web.setOnApplyWindowInsetsListener((v,insets)->{
            v.setPadding(insets.getSystemWindowInsetLeft(),insets.getSystemWindowInsetTop(),insets.getSystemWindowInsetRight(),insets.getSystemWindowInsetBottom());
            return insets;
        });
        setContentView(web);
        WebSettings options=web.getSettings();
        options.setJavaScriptEnabled(true);options.setDomStorageEnabled(true);
        options.setAllowFileAccess(false);options.setAllowContentAccess(false);
        options.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        options.setCacheMode(WebSettings.LOAD_NO_CACHE);
        web.setWebViewClient(new WebViewClient(){
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest req){
                Uri uri=req.getUrl();
                if(!ORIGIN.equals(uri.getScheme()+"://"+uri.getAuthority())||!"GET".equals(req.getMethod()))return reject();
                String path=uri.getPath();
                try{
                    if("/incoming".equals(path)&&incoming!=null){
                        String type=getContentResolver().getType(incoming);
                        if(type==null||!type.matches("image/(jpeg|png|webp|gif)"))type="application/octet-stream";
                        return respond(type,getContentResolver().openInputStream(incoming));
                    }
                    if("/phone".equals(path))path="/index.html";
                    if(path==null||!path.matches("/[A-Za-z0-9_-]+[.](html|mjs|css|svg|woff)"))return reject();
                    String mime=path.endsWith(".html")?"text/html":path.endsWith(".mjs")?"text/javascript":path.endsWith(".css")?"text/css":path.endsWith(".svg")?"image/svg+xml":"font/woff";
                    return respond(mime,getAssets().open(path.substring(1)));
                }catch(Exception e){return reject();}
            }
            @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest request){
                Uri u=request.getUrl();
                if(request.isForMainFrame()&&request.hasGesture()&&("https".equals(u.getScheme())||"http".equals(u.getScheme()))){
                    try{startActivity(new Intent(Intent.ACTION_VIEW,u).addCategory(Intent.CATEGORY_BROWSABLE));}catch(Exception e){toast("No browser available");}
                }
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient(){
            @Override public boolean onShowFileChooser(WebView w,ValueCallback<Uri[]> cb,FileChooserParams params){
                finishPicker(null);picker=cb;
                if(params.isCaptureEnabled()){withCamera(()->takePhoto());return true;}
                Intent pick=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE);
                pick.setType(Arrays.asList(params.getAcceptTypes()).contains("image/*")?"image/*":"*/*");
                pick.putExtra(Intent.EXTRA_ALLOW_MULTIPLE,params.getMode()==FileChooserParams.MODE_OPEN_MULTIPLE);
                try{startActivityForResult(pick,PICK);}catch(Exception e){finishPicker(null);}
                return true;
            }
        });
        web.addJavascriptInterface(bridge,"NexsyncDevice");
        web.loadUrl(ORIGIN+"/phone");
    }
    WebResourceResponse respond(String type,InputStream in){
        Map<String,String> headers=new HashMap<>();
        headers.put("Content-Security-Policy","default-src 'self'; object-src 'none'; frame-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; img-src 'self' blob:; style-src 'self' 'unsafe-inline'");
        headers.put("Cache-Control","no-store");headers.put("X-Content-Type-Options","nosniff");
        return new WebResourceResponse(type,type.equals("font/woff")||type.equals("application/octet-stream")?null:"UTF-8",200,"OK",headers,in);
    }
    WebResourceResponse reject(){return new WebResourceResponse("text/plain","UTF-8",403,"Blocked",Collections.emptyMap(),new ByteArrayInputStream(new byte[0]));}
    void event(String data){runOnUiThread(()->{if(web!=null)web.evaluateJavascript("window.onDeviceEvent && window.onDeviceEvent("+data+")",null);});}
    void toast(String s){runOnUiThread(()->Toast.makeText(this,s,Toast.LENGTH_SHORT).show());}
    void alert(String app,String title){
        if(online&&titles)event("{\"kind\":\"notice\",\"app\":"+JSONObject.quote(app)+",\"title\":"+JSONObject.quote(title)+"}");
    }
    boolean active(){return online;}
    void withCamera(Runnable task){
        if(checkSelfPermission("android.permission.CAMERA")==PackageManager.PERMISSION_GRANTED){task.run();return;}
        afterPermission=task;requestPermissions(new String[]{"android.permission.CAMERA"},CAM_PERMISSION);
    }
    void takePhoto(){
        try{
            File dir=new File(getCacheDir(),"photos");dir.mkdirs();
            File f=File.createTempFile("shot",".jpg",dir);
            photo=FileProvider.getUriForFile(this,providerAuthority(),f);
            startActivityForResult(new Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT,photo)
                    .addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION|Intent.FLAG_GRANT_READ_URI_PERMISSION),SNAP);
        }catch(Exception e){toast("Camera unavailable");finishPicker(null);}
    }
    @Override public void onRequestPermissionsResult(int request,String[] names,int[] results){
        super.onRequestPermissionsResult(request,names,results);
        boolean ok=results.length>0&&results[0]==PackageManager.PERMISSION_GRANTED;
        if(request==CAM_PERMISSION){
            Runnable done=afterPermission;afterPermission=null;
            if(ok&&done!=null)done.run();else{finishPicker(null);toast("Camera permission needed");}
        }else if(request==NOTIFY_PERMISSION){
            if(ok)beginProjection();else toast("Enable notifications to keep the stop control visible");
        }
    }
    private void finishPicker(Uri[] value){if(picker!=null){picker.onReceiveValue(value);picker=null;}}
    void beginProjection(){
        if(!online)return;
        if(Build.VERSION.SDK_INT>=33&&checkSelfPermission("android.permission.POST_NOTIFICATIONS")!=PackageManager.PERMISSION_GRANTED){
            requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"},NOTIFY_PERMISSION);return;
        }
        startActivityForResult(getSystemService(MediaProjectionManager.class).createScreenCaptureIntent(),CAST);
    }
    @Override protected void onActivityResult(int request,int code,Intent data){
        super.onActivityResult(request,code,data);
        IntentResult scan=IntentIntegrator.parseActivityResult(request,code,data);
        if(scan!=null){
            if(scan.getContents()==null)return;
            try{
                Signal s=new Signal(scan.getContents());
                invite=s.key;prefs.edit().putString("base",s.base).apply();
                web.reload();
            }catch(Exception e){toast("Scan the fresh QR code on the Mac tray");}
            return;
        }
        if(request==CAST&&online&&code==RESULT_OK&&data!=null){
            stopService(new Intent(this,PreviewService.class));
            startForegroundService(new Intent(this,PreviewService.class).putExtra("grant",data));
        }else if(request==SNAP){finishPicker(code==RESULT_OK&&photo!=null?new Uri[]{photo}:null);photo=null;}
        else if(request==PICK){
            if(code!=RESULT_OK||data==null){finishPicker(null);return;}
            List<Uri> files=new ArrayList<>();
            if(data.getClipData()!=null){
                ClipData clip=data.getClipData();
                for(int i=0;i<Math.min(100,clip.getItemCount());i++)files.add(clip.getItemAt(i).getUri());
            }else files.add(data.getData());
            files.removeIf(u->u==null||!"content".equals(u.getScheme())||providerAuthority().equals(u.getAuthority()));
            finishPicker(files.toArray(new Uri[0]));
        }
    }
    @Override public void onNewIntent(Intent i){super.onNewIntent(i);setIntent(i);readShare(i);if(bridge.hasShare())event("{\"kind\":\"share\"}");}
    void readShare(Intent i){
        if(!Intent.ACTION_SEND.equals(i.getAction()))return;
        bridge.clearShare();
        try{
            Uri u=i.getParcelableExtra(Intent.EXTRA_STREAM);
            if(u!=null&&"content".equals(u.getScheme())&&!providerAuthority().equals(u.getAuthority())){
                try(Cursor c=getContentResolver().query(u,new String[]{OpenableColumns.DISPLAY_NAME,OpenableColumns.SIZE},null,null,null)){
                    if(c!=null&&c.moveToFirst()&&!c.isNull(1)&&c.getLong(1)>=0&&c.getLong(1)<=104857600){
                        shareName=c.getString(0);if(shareName==null)shareName="Shared file";incoming=u;return;
                    }
                }
                toast("Share a file of known size up to 100 MB");return;
            }
            CharSequence text=i.getCharSequenceExtra(Intent.EXTRA_TEXT);
            if(text!=null)shareText=text.subSequence(0,Math.min(4000,text.length())).toString();
        }catch(Exception e){toast("Cannot read this shared item");}
    }
    void choosePackages(){
        PackageManager pm=getPackageManager();
        TreeMap<String,String> apps=new TreeMap<>();
        for(ResolveInfo row:pm.queryIntentActivities(new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER),0)){
            String id=row.activityInfo.packageName;
            if(!id.equals(getPackageName()))apps.put(row.loadLabel(pm)+" · "+id,id);
        }
        String[] names=apps.keySet().toArray(new String[0]);
        Set<String> chosen=new HashSet<>(prefs.getStringSet("apps",Collections.emptySet()));
        boolean[] checked=new boolean[names.length];
        for(int i=0;i<names.length;i++)checked[i]=chosen.contains(apps.get(names[i]));
        new AlertDialog.Builder(this).setTitle("Allow new notification titles")
            .setMultiChoiceItems(names,checked,(d,i,on)->{String p=apps.get(names[i]);if(on)chosen.add(p);else chosen.remove(p);})
            .setPositiveButton("Save",(d,i)->prefs.edit().putStringSet("apps",chosen).apply())
            .setNegativeButton("Cancel",null).show();
    }
    @Override protected void onDestroy(){
        online=titles=false;
        if(current.get()==this)current.clear();
        bridge.stopMirror();bridge.abortSave();finishPicker(null);
        if(web!=null){web.removeJavascriptInterface("NexsyncDevice");web.destroy();web=null;}
        super.onDestroy();
    }
    @Override public void onConfigurationChanged(Configuration next) {
        super.onConfigurationChanged(next);
        if (web != null) web.evaluateJavascript("window.NexsyncAppearance?.refresh()", null);
    }

    public final class Device {
        @JavascriptInterface public boolean systemDark() {
            int mode = getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
            return mode == Configuration.UI_MODE_NIGHT_YES;
        }
        @JavascriptInterface public void setDarkBars(boolean dark) {
            runOnUiThread(() -> {
                if (web == null) return;
                int background = dark ? 0xff0a0a0b : 0xfffaf9f6;
                Window window = getWindow();
                View decor = window.getDecorView();
                web.setBackgroundColor(background);
                window.setStatusBarColor(background);
                window.setNavigationBarColor(background);
                int icons = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
                int flags = decor.getSystemUiVisibility();
                decor.setSystemUiVisibility(dark ? flags & ~icons : flags | icons);
            });
        }

        Uri dest;OutputStream out;long remaining;
        @JavascriptInterface public void scan(){runOnUiThread(()->withCamera(()->new IntentIntegrator(MainActivity.this)
            .setDesiredBarcodeFormats(IntentIntegrator.QR_CODE).setBeepEnabled(false).setPrompt("Scan the NEXSYNC code on your Mac").initiateScan()));}
        @JavascriptInterface public String takeInvite(){String s=invite;invite="";return s;}
        @JavascriptInterface public String signal(String path,String json){
            try{
                String result=Signal.post(prefs.getString("base",""),path,json);
                return "{\"status\":"+result.substring(0,3)+",\"body\":"+JSONObject.quote(result.substring(3))+"}";
            }catch(Exception e){return "{\"status\":503}";}
        }
        @JavascriptInterface public void connected(boolean on){
            online=on;if(!on){titles=false;stopMirror();}
        }
        @JavascriptInterface public void ping(){
            if(online)getSystemService(Vibrator.class).vibrate(VibrationEffect.createWaveform(new long[]{0,220,100,220},-1));
        }
        @JavascriptInterface public void alerts(boolean on){titles=online&&on;}
        @JavascriptInterface public void access(){
            runOnUiThread(()->new AlertDialog.Builder(MainActivity.this).setTitle("Notification access")
                .setMessage("Android grants broad notification access. Only titles from your selected apps are sent to a paired Mac after you allow alerts there. Titles can contain sensitive information.")
                .setPositiveButton("Open settings",(d,i)->startActivity(new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)))
                .setNegativeButton("Cancel",null).show());
        }
        @JavascriptInterface public void chooseApps(){runOnUiThread(()->choosePackages());}
        @JavascriptInterface public void mirror(){runOnUiThread(()->beginProjection());}
        @JavascriptInterface public void stopMirror(){stopService(new Intent(MainActivity.this,PreviewService.class));}
        @JavascriptInterface public void copy(String text){getSystemService(ClipboardManager.class).setPrimaryClip(ClipData.newPlainText("NEXSYNC",text));}
        @JavascriptInterface public String paste(){
            ClipData clip=getSystemService(ClipboardManager.class).getPrimaryClip();
            if(clip==null||clip.getItemCount()==0||clip.getItemAt(0).getText()==null)return "";
            return clip.getItemAt(0).getText().toString();
        }
        @JavascriptInterface public boolean hasShare(){return incoming!=null||!shareText.isEmpty();}
        @JavascriptInterface public void clearShare(){incoming=null;shareName=shareText="";}
        @JavascriptInterface public String shared(){return "{\"text\":"+JSONObject.quote(shareText)+",\"name\":"+JSONObject.quote(shareName)+"}";}
        @JavascriptInterface public synchronized boolean beginSave(String name,long size){
            if(out!=null||size<0||size>104857600||name.contains("/")||name.contains("\\"))return false;
            try{
                ContentValues values=new ContentValues();
                values.put(MediaStore.Downloads.DISPLAY_NAME,name);
                values.put(MediaStore.Downloads.IS_PENDING,1);
                String type=MimeTypeMap.getSingleton().getMimeTypeFromExtension(name.substring(name.lastIndexOf('.')+1).toLowerCase(Locale.ROOT));
                values.put(MediaStore.Downloads.MIME_TYPE,type==null?"application/octet-stream":type);
                values.put(MediaStore.Downloads.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/NEXSYNC");
                dest=getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,values);
                out=getContentResolver().openOutputStream(dest);
                if(out==null)throw new IOException();
                remaining=size;return true;
            }catch(Exception e){abortSave();return false;}
        }
        @JavascriptInterface public synchronized boolean block(String raw){
            try{
                if(raw.length()>65536)throw new IOException();
                byte[] bytes=Base64.decode(raw,Base64.NO_WRAP);
                if(bytes.length>remaining)throw new IOException();
                out.write(bytes);remaining-=bytes.length;return true;
            }catch(Exception e){abortSave();return false;}
        }
        @JavascriptInterface public synchronized void finishSave(){
            try{
                if(remaining!=0)throw new IOException();
                out.close();out=null;ContentValues values=new ContentValues();values.put(MediaStore.Downloads.IS_PENDING,0);
                if(getContentResolver().update(dest,values,null,null)!=1)throw new IOException();
                dest=null;toast("Saved in Downloads/NEXSYNC");
            }catch(Exception e){abortSave();toast("Download failed");}
        }
        synchronized void abortSave(){
            try{if(out!=null)out.close();}catch(Exception ignored){}
            try{if(dest!=null)getContentResolver().delete(dest,null,null);}catch(Exception ignored){}
            dest=null;out=null;
        }
    }
}
