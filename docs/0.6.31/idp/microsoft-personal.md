# Microsoft personal accounts

This page explains how to let users sign in to kwirth with their **personal Microsoft account**
(outlook.com, hotmail.com, live.com…), over OIDC. It needs neither Microsoft 365 nor an organization
directory. Work and school accounts are not accepted.

Two things are required: registering kwirth as an application at Microsoft (so Microsoft trusts the
sign-in redirects), and configuring that application in kwirth from the UI. Then you create the users in
kwirth as usual.

> You do **not** create user accounts at Microsoft. Users sign in with their own accounts. What you
> register is *your application*, once.

## Step 1 — Register kwirth at Microsoft

1. Go to the [Azure portal](https://portal.azure.com). The Azure sign-up can be done with a personal account.
2. Open **App registrations → New registration**:
   - **Supported account types**: the option for **personal Microsoft accounts only**.
   - **Redirect URI**: platform **Web**, with the value of the connector's own **Redirect URI** field
     (Step 2), unchanged. In local development it is
     `http://localhost:3883/core/auth/microsoft-personal/callback`.
3. Copy the **Application (client) ID** from *Overview*.
4. In **Certificates & secrets**, create a client secret and copy its **Value** (it is shown only once).
   It **expires**: renew it before its date.

## Step 2 — Configure the connector in kwirth

As an admin, open **menu → Manage extensions → Identity providers**, install **Microsoft personal
account** if it isn't listed, and open its **Settings** (⚙️). Paste the client ID and the client secret,
check that the **Redirect URI** is the registered one, enable it and save. No restart is needed.

## Step 3 — Create the users

In [User management](/0.6.31/usermanagement), create each user with the **email of their Microsoft
account as the id**, and select this connector as their IdP. A password is not required.

## More

The [connector's manual](/0.6.31/guide/extensions/idps/microsoft-personal) describes every field and the
errors you may find. See [IdP integration](/0.6.31/idp/index) for the general concepts.
