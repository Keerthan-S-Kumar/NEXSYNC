package studio.nexa.companion;

import java.net.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.regex.*;

// The scanned private endpoint handles pairing and authenticated local transfer.
// UI code and resources never come from that address.
public final class Signal {
    static final Pattern INVITE=Pattern.compile("http://([0-9]{1,3}(?:[.][0-9]{1,3}){3}):([1-9][0-9]{3,4})/phone#([a-f0-9]{40})");
    public final String base,key;
    public Signal(String value){
        Matcher match=INVITE.matcher(value);
        if(!match.matches()) throw new IllegalArgumentException();
        String[] parts=match.group(1).split("[.]");
        int port=Integer.parseInt(match.group(2));
        for(String p:parts) if(Integer.parseInt(p)>255||(p.length()>1&&p.startsWith("0")))throw new IllegalArgumentException();
        int a=Integer.parseInt(parts[0]), b=Integer.parseInt(parts[1]);
        if(port<1024||port>65535||!(a==10||a==192&&b==168||a==172&&b>=16&&b<=31))throw new IllegalArgumentException();
        base=value.substring(0,value.indexOf("/phone"));key=match.group(3);
    }
    public static String post(String base,String action,String json) throws IOException {
        if(!action.equals("challenge")&&!action.equals("offer")&&!action.equals("answer")&&!action.equals("relay"))throw new IOException();
        if(json.length()>(action.equals("relay")?550000:32768))throw new IOException();
        new Signal(base+"/phone#"+"0000000000000000000000000000000000000000");
        HttpURLConnection c=(HttpURLConnection)new URL(base+"/"+action).openConnection(Proxy.NO_PROXY);
        try{
            c.setInstanceFollowRedirects(false);
            c.setConnectTimeout(2200);c.setReadTimeout(3000);
            c.setRequestMethod("POST");c.setDoOutput(true);
            c.setRequestProperty("Origin",base);c.setRequestProperty("Content-Type","application/json");
            byte[] bytes=json.getBytes(StandardCharsets.UTF_8);c.setFixedLengthStreamingMode(bytes.length);
            try(OutputStream out=c.getOutputStream()){out.write(bytes);}
            int status=c.getResponseCode();
            if(status!=200)return Integer.toString(status);
            try(InputStream in=c.getInputStream();ByteArrayOutputStream buf=new ByteArrayOutputStream()){
                byte[] block=new byte[4096];
                int n;
                while((n=in.read(block))!=-1){if(buf.size()+n>(action.equals("relay")?550000:65536))throw new IOException();buf.write(block,0,n);}
                return "200"+buf.toString("UTF-8");
            }
        }finally{c.disconnect();}
    }
}
