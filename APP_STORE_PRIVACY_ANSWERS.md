# App Store Privacy Answers

Use this as the baseline when filling the App Privacy section in App Store Connect.

## Data Collection

Expected answer:

- No, this app does not collect data from this app.

## Reasoning

The game stores only:

- high score
- sound preference

Both are stored locally on the device using AsyncStorage and are not transmitted off-device.

## Tracking

Expected answer:

- No, this app does not use data for tracking.

## Third-Party Data

Expected answer:

- No analytics SDK
- No ad SDK
- No account system
- No user profile
- No purchases
- No external backend

## Permissions

Current app behavior:

- does not use microphone recording
- does not use camera
- does not use location
- does not use contacts
- does not use photos

## Before Submission

Double-check in App Store Connect that:

- privacy policy URL points to your hosted `privacy-policy.html`
- support contact uses `techyeverythingteam@gmail.com` or your final support page
- answers still match the shipped build
