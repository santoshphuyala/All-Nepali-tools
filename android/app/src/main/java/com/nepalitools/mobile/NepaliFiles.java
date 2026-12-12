package com.nepalitools.mobile;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.util.Base64;
import android.webkit.MimeTypeMap;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.IOException;
import java.io.OutputStream;
import java.util.Locale;
import java.util.concurrent.atomic.AtomicReference;

/** Save only to a document the user picks, with no general storage permissions. */
@CapacitorPlugin(name = "NepaliFiles")
public class NepaliFiles extends Plugin {
    private final AtomicReference<String> pending = new AtomicReference<>();

    @PluginMethod
    public void save(PluginCall call) {
        String name = call.getString("filename", "");
        String payload = call.getString("payload");
        if (payload == null || name.isEmpty() || name.equals(".") || name.equals("..")
            || name.matches(".*[\\p{Cntrl}/\\\\:].*")) {
            call.reject("Invalid export");
            return;
        }
        // Capacitor persists pending activity arguments in a size-limited Bundle.
        // Keep the actual backup in memory only, never in the Intent or Bundle.
        call.getData().remove("payload");
        if (!pending.compareAndSet(null, payload)) {
            call.reject("Another file is being saved");
            return;
        }

        String extension = name.substring(name.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT);
        String type = MimeTypeMap.getSingleton().getMimeTypeFromExtension(extension);
        Intent picker = new Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType(type == null ? "application/octet-stream" : type)
            .putExtra(Intent.EXTRA_TITLE, name);
        getBridge().executeOnMainThread(() -> {
            try {
                startActivityForResult(call, picker, "onDocumentChosen");
            } catch (RuntimeException error) {
                pending.set(null);
                call.reject("Could not open the document picker", error);
            }
        });
    }

    @ActivityCallback
    private void onDocumentChosen(PluginCall call, ActivityResult result) {
        String payload = pending.getAndSet(null);
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK) {
            call.resolve(new JSObject().put("saved", false));
            return;
        }
        Intent data = result.getData();
        Uri document = data == null ? null : data.getData();
        if (payload == null || document == null || !"content".equals(document.getScheme())) {
            call.reject("Export interrupted; please try again");
            return;
        }
        // Do not block the UI thread or acknowledge a backup before close succeeds.
        getBridge().execute(() -> {
            try (OutputStream out = getContext().getContentResolver().openOutputStream(document, "wt")) {
                if (out == null) throw new IOException("Document unavailable");
                out.write(Base64.decode(payload, Base64.DEFAULT));
            } catch (IOException | RuntimeException error) {
                call.reject("Could not write the document", error);
                return;
            }
            call.resolve(new JSObject().put("saved", true));
        });
    }
}
