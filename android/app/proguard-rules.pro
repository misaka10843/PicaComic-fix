# Room creates WorkManager's generated database through reflection at startup.
# Preserve its constructor when R8 processes the release application.
-keep class androidx.work.impl.WorkDatabase_Impl {
    public <init>();
}
