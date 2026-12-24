package com.nepalitools.app;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.util.Base64;
import android.util.Base64InputStream;
import android.util.Base64OutputStream;
import android.webkit.MimeTypeMap;
import android.provider.OpenableColumns;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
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
    private static final int MAX_IMPORT_BYTES = 64 * 1024 * 1024;
    private final AtomicReference<String> pending = new AtomicReference<>();
    private final java.util.concurrent.atomic.AtomicBoolean opening = new java.util.concurrent.atomic.AtomicBoolean(false);

    @PluginMethod
    public void open(PluginCall call) {
        if (!opening.compareAndSet(false, true)) {
            call.reject("Another file is already being opened");
            return;
        }
        Intent picker = new Intent(Intent.ACTION_OPEN_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType("*/*")
            .putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"application/json", "text/json", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "application/octet-stream"});
        getBridge().executeOnMainThread(() -> {
            try {
                startActivityForResult(call, picker, "onDocumentOpened");
            } catch (RuntimeException error) {
                opening.set(false);
                call.reject("Could not open the backup picker", error);
            }
        });
    }

    @ActivityCallback
    private void onDocumentOpened(PluginCall call, ActivityResult result) {
        opening.set(false);
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK) {
            call.resolve(new JSObject().put("selected", false));
            return;
        }
        Intent data = result.getData();
        Uri document = data == null ? null : data.getData();
        if (document == null || !"content".equals(document.getScheme())) {
            call.reject("The selected backup could not be accessed");
            return;
        }
        getBridge().execute(() -> {
            try (InputStream in = getContext().getContentResolver().openInputStream(document);
                 ByteArrayOutputStream encoded = new ByteArrayOutputStream()) {
                if (in == null) throw new IOException("Document provider returned no data");
                byte[] buffer = new byte[16 * 1024];
                int total = 0, count;
                // Encode as bytes arrive instead of retaining a second raw
                // 64 MiB array and making another Base64 copy afterwards.
                try (Base64OutputStream out = new Base64OutputStream(encoded, Base64.NO_WRAP)) {
                    while ((count = in.read(buffer)) != -1) {
                        total += count;
                        if (total > MAX_IMPORT_BYTES) throw new IOException("Backup exceeds the 64 MiB import limit");
                        out.write(buffer, 0, count);
                    }
                }
                String name = queryDisplayName(document);
                call.resolve(new JSObject()
                    .put("selected", true)
                    .put("filename", name)
                    .put("bytes", total)
                    .put("payload", encoded.toString(StandardCharsets.US_ASCII.name())));
            } catch (IOException | RuntimeException error) {
                call.reject("Could not read selected backup: " + error.getMessage(), error);
            }
        });
    }

    private String queryDisplayName(Uri uri) {
        String name = null;
        try (android.database.Cursor cursor = getContext().getContentResolver().query(uri,
                new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) name = cursor.getString(0);
        } catch (RuntimeException ignored) { }
        return name == null || name.trim().isEmpty() ? "backup.json" : name;
    }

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
            try (InputStream encoded = new Base64InputStream(
                     new ByteArrayInputStream(payload.getBytes(StandardCharsets.US_ASCII)), Base64.DEFAULT);
                 OutputStream out = getContext().getContentResolver().openOutputStream(document, "wt")) {
                if (out == null) throw new IOException("Document unavailable");
                byte[] buffer = new byte[16 * 1024];
                int count;
                while ((count = encoded.read(buffer)) != -1) out.write(buffer, 0, count);
            } catch (IOException | RuntimeException error) {
                call.reject("Could not write the document", error);
                return;
            }
            call.resolve(new JSObject().put("saved", true));
        });
    }
}
