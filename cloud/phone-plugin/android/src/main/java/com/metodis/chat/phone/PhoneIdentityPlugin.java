package com.metodis.chat.phone;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.telephony.SubscriptionInfo;
import android.telephony.SubscriptionManager;
import android.telephony.TelephonyManager;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import com.google.android.gms.auth.api.identity.GetPhoneNumberHintIntentRequest;
import com.google.android.gms.auth.api.identity.Identity;
import com.google.android.gms.common.api.ApiException;
import com.google.android.gms.tasks.Task;

import java.util.ArrayList;
import java.util.List;

@CapacitorPlugin(
    name = "PhoneIdentity",
    permissions = {
        @Permission(alias = "phone", strings = {
            Manifest.permission.READ_PHONE_NUMBERS,
            Manifest.permission.READ_PHONE_STATE
        })
    }
)
public class PhoneIdentityPlugin extends Plugin {

    private static final int HINT_REQ = 47031;

    @PluginMethod
    public void getSimNumbers(PluginCall call) {
        if (getPermissionState("phone") != com.getcapacitor.PermissionState.GRANTED) {
            requestPermissionForAlias("phone", call, "onPhonePerm");
            return;
        }
        readSims(call);
    }

    @PermissionCallback
    private void onPhonePerm(PluginCall call) {
        if (getPermissionState("phone") != com.getcapacitor.PermissionState.GRANTED) {
            JSObject r = new JSObject();
            r.put("numbers", new com.getcapacitor.JSArray());
            r.put("error", "permission_denied");
            call.resolve(r);
            return;
        }
        readSims(call);
    }

    @SuppressWarnings("MissingPermission")
    private void readSims(PluginCall call) {
        com.getcapacitor.JSArray arr = new com.getcapacitor.JSArray();
        try {
            Context ctx = getContext();
            SubscriptionManager sm = (SubscriptionManager) ctx.getSystemService(Context.TELEPHONY_SUBSCRIPTION_SERVICE);
            TelephonyManager tm = (TelephonyManager) ctx.getSystemService(Context.TELEPHONY_SERVICE);
            if (sm != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP_MR1) {
                List<SubscriptionInfo> list = sm.getActiveSubscriptionInfoList();
                if (list != null) {
                    for (SubscriptionInfo si : list) {
                        String num = null;
                        try {
                            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                                // getLine1NumberForSubscriber imza/izni gerektirebilir; hata olursa yut
                                num = tm.getLine1Number(si.getSubscriptionId());
                            } else {
                                num = tm.getLine1Number(si.getSubscriptionId());
                            }
                        } catch (Throwable t) {
                            num = null;
                        }
                        if (num == null && tm != null) {
                            try { num = tm.getLine1Number(); } catch (Throwable t) { num = null; }
                        }
                        if (num != null && !num.trim().isEmpty()) {
                            JSObject o = new JSObject();
                            o.put("number", num.trim());
                            o.put("slot", si.getSimSlotIndex());
                            o.put("carrier", String.valueOf(si.getCarrierName()));
                            arr.put(o);
                        }
                    }
                }
            }
        } catch (Throwable t) {
            // izin yoksa veya cihaz desteklemiyorsa bos don
        }
        JSObject r = new JSObject();
        r.put("numbers", arr);
        call.resolve(r);
    }

    @PluginMethod
    public void getPhoneNumberHint(PluginCall call) {
        try {
            GetPhoneNumberHintIntentRequest req = GetPhoneNumberHintIntentRequest.builder().build();
            Task<android.app.PendingIntent> piTask = Identity.getSignInClient(getContext()).getPhoneNumberHintIntent(req);
            piTask.addOnSuccessListener(pendingIntent -> {
                try {
                    startActivityForResult(call, pendingIntent, "onHintResult");
                } catch (Exception e) {
                    call.reject("hint_start_failed");
                }
            }).addOnFailureListener(e -> call.reject("hint_unavailable"));
        } catch (Throwable t) {
            call.reject("hint_unavailable");
        }
    }

    @Override
    protected void handleOnActivityResult(int requestCode, int resultCode, Intent data) {
        super.handleOnActivityResult(requestCode, resultCode, data);
        PluginCall saved = getSavedCall();
        if (saved == null) return;
        try {
            String num = Identity.getSignInClient(getContext()).getPhoneNumberFromIntent(data);
            JSObject r = new JSObject();
            r.put("number", num == null ? "" : num);
            saved.resolve(r);
        } catch (ApiException e) {
            saved.reject("hint_cancelled");
        } catch (Throwable t) {
            saved.reject("hint_failed");
        }
    }
}
