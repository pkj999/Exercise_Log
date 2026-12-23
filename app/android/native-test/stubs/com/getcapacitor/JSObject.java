package com.getcapacitor;

import org.json.JSONException;
import org.json.JSONObject;

/** 점검용 최소 흉내 (진짜는 Capacitor) — 이 앱 코드가 쓰는 만큼만 */
public class JSObject extends JSONObject {
    public JSObject() { super(); }
    public JSObject(String json) throws JSONException { super(json); }
}
