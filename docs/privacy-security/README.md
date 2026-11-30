# Privacy and security

Use synthetic data during development. Plan consent, data minimisation, encryption, access control, retention, audit logs, revocation, DPIA and Kenyan data protection compliance before processing real health/location/audio/video data.

The Android phone keeps GS77 heart-rate samples in app-private SQLite storage, including a pending-upload queue. The original `heart_rate_history.json` is imported without deletion. Source code for pairing and cloud routes is present, but sync is not verified or deployed. Do not use real health data until AppDeploy tables and route/runtime contracts are provisioned and verified, then test pairing, upload, revocation, and owner isolation.

Paired Android credentials are stored with AndroidX Security/EncryptedSharedPreferences backed by an Android Keystore MasterKey. The backend source stores only credential hashes and returns the plaintext device credential once during pairing. The Android app retains local readings after upload failure or local unpairing; server-side revocation must be performed from the authenticated dashboard.

Real readings are identifiable as device-originated `heartRate` records and are not written into generated simulator storage. Define and implement a user-visible retention period, account export/deletion, and server-side device revocation before enabling cloud collection. Current list queries are bounded but use application-side filtering and are not production-scale partitioned queries. A heart-rate reading alone is not a confirmed emergency and this prototype is not a medical device.