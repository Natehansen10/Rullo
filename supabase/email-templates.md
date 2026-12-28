# Rullo sign-in emails

Paste these after custom SMTP (Resend) is saved. Supabase dashboard: Authentication, Emails, Templates.
Use the same body for both templates. The app accepts the link or the 6-digit code from either one.

## Magic link

Subject: Your Rullo sign-in

```html
<h2>Sign in to Rullo</h2>
<p><a href="{{ .RedirectTo }}&token_hash={{ .TokenHash }}">Sign in</a></p>
<p>Or type this code in Rullo: <strong>{{ .Token }}</strong></p>
<p>The link and code work once and expire in an hour. If you did not ask to sign in, ignore this email.</p>
```

## Confirm signup (what a brand-new email address gets)

Subject: Welcome to Rullo

```html
<h2>Welcome to Rullo</h2>
<p><a href="{{ .RedirectTo }}&token_hash={{ .TokenHash }}">Finish signing in</a></p>
<p>Or type this code in Rullo: <strong>{{ .Token }}</strong></p>
<p>The link and code work once and expire in an hour. If you did not ask for a Rullo account, ignore this email.</p>
```

## Reset password (added Dec 28, 2026, for the login page)

Subject: Reset your Rullo password

```html
<h2>Reset your Rullo password</h2>
<p><a href="{{ .RedirectTo }}&token_hash={{ .TokenHash }}">Set a new password</a></p>
<p>Or type this code in Rullo: <strong>{{ .Token }}</strong></p>
<p>The link and code work once and expire in an hour. If you did not ask for this, ignore this email: your password stays the same.</p>
```
