import java.util.zip.ZipFile;
import com.android.tools.apk.analyzer.BinaryXmlParser;
class ReadManifest {
    public static void main(String[] args) throws Exception {
        try (ZipFile archive = new ZipFile(args[0])) {
            byte[] xml = archive.getInputStream(archive.getEntry("AndroidManifest.xml")).readAllBytes();
            System.out.write(BinaryXmlParser.decodeXml(xml));
        }
    }
}
