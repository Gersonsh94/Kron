// std_http and std_websocket inside a Java machine, as on Android: TLS is
// Java's, the rest Kron's. On a Linux with a JDK, from this folder:
//
//   kronc java_net.kr --target=linux --lib -o libjava_net.so
//   javac KronNet.java
//   java -Djavax.net.ssl.trustStore=store -Djavax.net.ssl.trustStorePassword=... \
//        -Xcheck:jni KronNet https://host/ wss://host/echo
//
// Each address is asked for (https) or gets a message that has to come back
// (wss). A server with a bad certificate has to be refused.
public class KronNet {
    static native int run(String url);
    public static void main(String[] a) {
        System.load(new java.io.File("libjava_net.so").getAbsolutePath());
        for (String u : a) System.out.println("-> " + run(u));
    }
}
