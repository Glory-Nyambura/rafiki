# Rafiki ML workspace

This folder is a scaffold. The first planned experiment is wearable sensor data exploration using WESAD. WESAD labels neutral, stress and amusement conditions; it is not a medical emergency dataset and must not be presented as training data for heart-attack/stroke detection.

Recommended first sequence: inspect dataset terms -> download approved copy -> inspect metadata and sampling frequencies -> plot wrist signals -> participant-level split -> baseline stress/activity classification -> evaluate sensitivity/specificity and subject generalisation.

Never use a random row-level split for participant-recorded time series when it would leak participant-specific patterns across train and test.
