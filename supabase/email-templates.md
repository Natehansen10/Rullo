# Rullo sign-in emails

Paste these in the Supabase dashboard: Authentication, Emails, Templates. Each email has a button that signs in with one tap and the code on a line of its own, large, so it is easy to select and copy. The app keeps only the digits of whatever is pasted.

The code's length is Supabase's Email OTP length (Authentication, Sign In / Providers, Email). Set it to 6. The app also takes 6 to 10 digits.

Emails cannot run a copy button (mail apps strip scripts), so the code is set apart for a long press or double click instead.

## Magic link

Subject: Your Rullo sign-in

```html
<div style="font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#1d1d1b;max-width:480px">
  <h2 style="margin:0 0 16px">Sign in to Rullo</h2>
  <p style="margin:0 0 24px"><a href="{{ .RedirectTo }}&token_hash={{ .TokenHash }}" style="display:inline-block;padding:14px 28px;border-radius:999px;background:#1d1d1b;color:#ffffff;font-weight:700;text-decoration:none">Sign in</a></p>
  <p style="margin:0 0 8px">Or copy this code into Rullo:</p>
  <p style="margin:0 0 24px;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:34px;font-weight:700;letter-spacing:6px;user-select:all;-webkit-user-select:all">{{ .Token }}</p>
  <p style="margin:0;color:#6b6b66;font-size:14px">The link and code work once and expire in an hour. If you did not ask to sign in, ignore this email.</p>
</div>
```

## Confirm signup (what a brand-new email address gets)

Subject: Welcome to Rullo

```html
<div style="font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#1d1d1b;max-width:480px">
  <h2 style="margin:0 0 16px">Welcome to Rullo</h2>
  <p style="margin:0 0 24px"><a href="{{ .RedirectTo }}&token_hash={{ .TokenHash }}" style="display:inline-block;padding:14px 28px;border-radius:999px;background:#1d1d1b;color:#ffffff;font-weight:700;text-decoration:none">Finish signing up</a></p>
  <p style="margin:0 0 8px">Or copy this code into Rullo:</p>
  <p style="margin:0 0 24px;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:34px;font-weight:700;letter-spacing:6px;user-select:all;-webkit-user-select:all">{{ .Token }}</p>
  <p style="margin:0;color:#6b6b66;font-size:14px">The link and code work once and expire in an hour. If you did not ask for a Rullo account, ignore this email.</p>
</div>
```

## Reset password

Subject: Reset your Rullo password

```html
<div style="font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#1d1d1b;max-width:480px">
  <h2 style="margin:0 0 16px">Reset your Rullo password</h2>
  <p style="margin:0 0 24px"><a href="{{ .RedirectTo }}&token_hash={{ .TokenHash }}" style="display:inline-block;padding:14px 28px;border-radius:999px;background:#1d1d1b;color:#ffffff;font-weight:700;text-decoration:none">Set a new password</a></p>
  <p style="margin:0 0 8px">Or copy this code into Rullo:</p>
  <p style="margin:0 0 24px;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:34px;font-weight:700;letter-spacing:6px;user-select:all;-webkit-user-select:all">{{ .Token }}</p>
  <p style="margin:0;color:#6b6b66;font-size:14px">The link and code work once and expire in an hour. If you did not ask for this, ignore this email: your password stays the same.</p>
</div>
```
