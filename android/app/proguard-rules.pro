# Keep JavaScript bridge methods intact under R8 minification
-keepclassmembers class com.yapoomessenger.app.** {
    @android.webkit.JavascriptInterface <methods>;
}
-keepattributes JavascriptInterface
-keepattributes *Annotation*
