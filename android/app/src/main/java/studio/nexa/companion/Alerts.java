package studio.nexa.companion;
import android.app.Notification;
import android.app.KeyguardManager;
import android.service.notification.*;
import java.util.Collections;

public class Alerts extends NotificationListenerService {
    @Override public void onNotificationPosted(StatusBarNotification row){
        MainActivity activity=MainActivity.current.get();
        if(activity==null||!activity.active()||row==null||getSystemService(KeyguardManager.class).isDeviceLocked())return;
        String pkg=row.getPackageName();
        if(!getSharedPreferences("nexa",MODE_PRIVATE).getStringSet("apps",Collections.emptySet()).contains(pkg))return;
        Notification n=row.getNotification();
        if(n==null||n.extras==null||n.visibility==Notification.VISIBILITY_SECRET||row.isOngoing())return;
        CharSequence text=n.extras.getCharSequence(Notification.EXTRA_TITLE);
        if(text==null||text.length()>120||text.toString().matches("(?is).*(?:[0-9]{4}|otp|passcode|verification|one.time|security code).*"))return;
        String label=pkg;
        try{label=getPackageManager().getApplicationLabel(getPackageManager().getApplicationInfo(pkg,0)).toString();}
        catch(Exception ignored){}
        activity.alert(label,text.toString());
    }
}
