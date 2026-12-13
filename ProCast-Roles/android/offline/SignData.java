import java.io.*;
import java.nio.file.*;
import java.security.*;
import java.util.Arrays;

// Sign the v2 signer block without writing an unencrypted private key.
class SignData {
    public static void main(String[] args) throws Exception {
        Path dir=Paths.get(args[0]);
        char[] pass=Files.readString(dir.resolve("password.txt")).trim().toCharArray();
        try {
            KeyStore ks=KeyStore.getInstance("PKCS12");
            try(InputStream in=Files.newInputStream(dir.resolve("observer.p12"))){ks.load(in,pass);}
            if(!Arrays.equals(ks.getCertificate("observer").getEncoded(),Files.readAllBytes(dir.resolve("observer.cer"))))
                throw new GeneralSecurityException("Signing certificate mismatch");
            Signature s=Signature.getInstance("SHA256withRSA");
            s.initSign((PrivateKey)ks.getKey("observer",pass));
            s.update(System.in.readAllBytes());
            System.out.write(s.sign());System.out.flush();
        } finally {Arrays.fill(pass,'\0');}
    }
}
