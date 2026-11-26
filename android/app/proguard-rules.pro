# Keep Supabase & Kotlinx Serialization models intact in release builds
-keepattributes *Annotation*, InnerClasses
-dontnote kotlinx.serialization.SerializationKt
-keepclassmembers class com.mywav.awards2026.data.model.** { *; }
-keep,includedescriptorclasses class com.mywav.awards2026.data.model.**$$serializer { *; }
