# kotlinx.serialization reaches the generated serializers reflectively, so R8
# sees nothing using them. Without these a release build throws
# SerializationException at the first decode. From
# https://github.com/Kotlin/kotlinx.serialization#android.
-keepattributes *Annotation*, InnerClasses
-dontnote kotlinx.serialization.AnnotationsKt
-keepclasseswithmembers class kotlinx.serialization.json.** {
    kotlinx.serialization.KSerializer serializer(...);
}
-keep,includedescriptorclasses class com.artifact.menagerie.core.**$$serializer { *; }
-keepclassmembers class com.artifact.menagerie.core.** {
    *** Companion;
}
-keepclasseswithmembers class com.artifact.menagerie.core.** {
    kotlinx.serialization.KSerializer serializer(...);
}

# OkHttp references optional platform integrations it does not require.
-dontwarn okhttp3.internal.platform.**
-dontwarn org.conscrypt.**
-dontwarn org.bouncycastle.**
-dontwarn org.openjsse.**

# Tink (behind security-crypto) is annotated with errorprone annotations it
# does not ship; R8 fails the build on the missing classes otherwise.
-dontwarn com.google.errorprone.annotations.**
