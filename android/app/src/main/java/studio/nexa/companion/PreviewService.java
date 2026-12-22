package studio.nexa.companion;
import android.app.*;
import android.content.*;
import android.content.pm.ServiceInfo;
import android.graphics.*;
import android.hardware.display.*;
import android.media.Image;
import android.media.ImageReader;
import android.media.projection.*;
import android.os.*;
import android.util.*;
import java.io.ByteArrayOutputStream;

// View-only, consent per session. Never stores frames. No audio or control channel.
public class PreviewService extends Service {
    private MediaProjection projection;
    private VirtualDisplay display;
    private ImageReader reader;
    private HandlerThread worker;
    private Handler handler;
    private volatile boolean stopped;
    private long last;
    @Override public IBinder onBind(Intent intent){return null;}
    @Override public int onStartCommand(Intent intent,int flags,int id){
        if(intent==null||"stop".equals(intent.getAction())){stopSelf();return START_NOT_STICKY;}
        if(projection!=null)return START_NOT_STICKY;
        try{
            NotificationManager nm=getSystemService(NotificationManager.class);
            nm.createNotificationChannel(new NotificationChannel("mirror","Screen preview",NotificationManager.IMPORTANCE_LOW));
            PendingIntent end=PendingIntent.getService(this,77,new Intent(this,PreviewService.class).setAction("stop"),PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
            Notification n=new Notification.Builder(this,"mirror").setContentTitle("NEXSYNC is sharing your screen")
                .setContentText("Tap to stop sharing with your Mac").setSmallIcon(R.drawable.nexsync_status).setOngoing(true)
                .setContentIntent(end).addAction(new Notification.Action.Builder(android.R.drawable.ic_menu_close_clear_cancel,"Stop",end).build()).build();
            startForeground(42,n,ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION);
            Intent grant=intent.getParcelableExtra("grant");
            projection=getSystemService(MediaProjectionManager.class).getMediaProjection(Activity.RESULT_OK,grant);
            projection.registerCallback(new MediaProjection.Callback(){
                @Override public void onStop(){stopSelf();}
            },new Handler(Looper.getMainLooper()));
            DisplayMetrics dm=getResources().getDisplayMetrics();
            int w=dm.widthPixels,h=dm.heightPixels;
            if(Build.VERSION.SDK_INT>=30){
                Rect bounds=getSystemService(android.view.WindowManager.class).getMaximumWindowMetrics().getBounds();
                w=bounds.width();h=bounds.height();
            }
            double scale=Math.min(1.0,960.0/Math.max(w,h));
            w=Math.max(2,(int)(w*scale)/2*2);h=Math.max(2,(int)(h*scale)/2*2);
            worker=new HandlerThread("NEXSYNC preview");worker.start();handler=new Handler(worker.getLooper());
            reader=ImageReader.newInstance(w,h,PixelFormat.RGBA_8888,2);
            reader.setOnImageAvailableListener(this::frame,handler);
            display=projection.createVirtualDisplay("NEXSYNC",w,h,dm.densityDpi,DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR,reader.getSurface(),null,handler);
            if(display==null)stopSelf();
            handler.postDelayed(this::stopSelf,600000L);
        }catch(Exception e){stopSelf();}
        return START_NOT_STICKY;
    }
    void frame(ImageReader src){
        if(stopped)return;
        MainActivity a=MainActivity.current.get();
        if(a==null||!a.active()||getSystemService(KeyguardManager.class).isDeviceLocked()){stopSelf();return;}
        try(Image image=src.acquireLatestImage()){
            long now=SystemClock.elapsedRealtime();
            if(image==null||now-last<240)return;
            last=now;
            Image.Plane p=image.getPlanes()[0];
            int stride=p.getRowStride()/p.getPixelStride();
            Bitmap padded=Bitmap.createBitmap(stride,image.getHeight(),Bitmap.Config.ARGB_8888);
            padded.copyPixelsFromBuffer(p.getBuffer());
            Bitmap shot=Bitmap.createBitmap(padded,0,0,image.getWidth(),image.getHeight());
            ByteArrayOutputStream bytes=new ByteArrayOutputStream();
            shot.compress(Bitmap.CompressFormat.JPEG,58,bytes);
            if(shot!=padded)shot.recycle();padded.recycle();
            if(bytes.size()<=210000&&!stopped&&a.active()){
                a.event("{\"kind\":\"frame\",\"data\":\""+Base64.encodeToString(bytes.toByteArray(),Base64.NO_WRAP)+"\"}");
            }
        }catch(Exception e){stopSelf();}
    }
    @Override public void onDestroy(){
        stopped=true;
        if(handler!=null)handler.removeCallbacksAndMessages(null);
        if(display!=null)display.release();
        if(reader!=null)reader.close();
        if(projection!=null)projection.stop();
        if(worker!=null)worker.quitSafely();
        MainActivity a=MainActivity.current.get();
        if(a!=null)a.event("{\"kind\":\"ended\"}");
        stopForeground(STOP_FOREGROUND_REMOVE);
        super.onDestroy();
    }
}
