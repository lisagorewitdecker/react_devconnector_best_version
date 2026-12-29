# React DevConnector 3.0 Best Version

> Social network for developers

This is a MERN stack application from the "MERN Stack Front To Back" course
on [Udemy][udemy]. It is a small social network app that includes
authentication, profiles and forum posts.

**Do not share any tokens that have permissions.** This would leave your
account or repositories vulnerable, depending on the permissions set.

It would also be worth adding your `default.json` config file to `.gitignore`.
If git has been previously tracking your `default.json` file then:

```bash
git rm --cached config/default.json
```

Then add your token to the config file and confirm that it is untracked with
`git status` before pushing to GitHub.

If you accidentally push a valid access token to GitHub, GitHub will revoke it.

## Component reuse ♻️

The EditProfile and CreateProfile components have been combined into
[`ProfileForm.jsx`](client/src/components/profile-forms/ProfileForm.jsx).
Most of its logic came from the refactored EditProfile component, which was
changed to fix issues with `useEffect`.

If you want to address the linter warnings in EditProfile, this is the
component to update.

## Log user out on token expiration 🔐

If the JSON Web Token expires, the application logs out the user and ends the
authenticated session.

We do this with an [Axios interceptor][axios-interceptors] and an Axios
instance. The interceptor checks each API response for a `401` status, which
means the token expired, is invalid, or was not sent. The application then
logs out the user and clears the profile from Redux state.

The interceptor and Axios instance are implemented in
[`client/src/utils/api.js`](client/src/utils/api.js).

Using an Axios instance also simplifies the action creators in
[`client/src/actions/auth.js`](client/src/actions/auth.js),
[`client/src/actions/profile.js`](client/src/actions/profile.js), and
[`client/src/actions/post.js`](client/src/actions/post.js).

This change also requires the updated
[`client/src/utils/setAuthToken.js`](client/src/utils/setAuthToken.js), which
depends on [`client/src/utils/api.js`](client/src/utils/api.js). Consider
using a [Redux subscription][redux-subscription] to set the auth token in the
headers and local storage.

## Remove Moment 🗑️

As some of you may be aware, [Moment.js][moment] (a dependency of
[react-moment][react-moment]) has become _legacy code_.
The maintainers of Moment.js now recommend finding an alternative to their
package.

> Moment.js is a legacy project, now in maintenance mode.\
> In most cases, you should choose a different library.\
> For more details and recommendations, see Project Status in the docs.\
> Thank you.

Create a [`formatDate.js`](client/src/utils/formatDate.js) file with the
following code:

```javascript
function formatDate(date) {
  return new Intl.DateTimeFormat().format(new Date(date));
}

export default formatDate;
```

Then import the function into the Education component:

```javascript
import formatDate from '../../utils/formatDate';
```

And use it instead of Moment...

```jsx
<td>
  {formatDate(edu.from)} - {edu.to ? formatDate(edu.to) : 'Now'}
</td>
```

Wherever you use `<Moment />`, you can use the `formatDate` function instead.
Update these files:

- [`Education.jsx`](client/src/components/dashboard/Education.jsx)
- [`Experience.jsx`](client/src/components/dashboard/Experience.jsx)
- [`CommentItem.jsx`](client/src/components/post/CommentItem.jsx)
- [`PostItem.jsx`](client/src/components/posts/PostItem.jsx)
- [`ProfileEducation.jsx`](client/src/components/profile/ProfileEducation.jsx)
- [`ProfileExperience.jsx`](client/src/components/profile/ProfileExperience.jsx)

You can now uninstall **react-moment** and **moment** from your project.

## React Router V6 🧭

Since the course was released, [React Router](https://reactrouter.com) has
been updated to version 6, which includes some breaking changes.
See the official [React Router v5 upgrade guide][router-upgrade].

### To summarize the changes

Instead of a `<Switch />`, we now use a [`<Routes />`](https://reactrouter.com)
component.

The [`<Route />`](https://reactrouter.com) component no longer receives a
**_component_** prop; instead, we pass a **_element_** prop, which should be a
React element (JSX). Routing is also relative to the component.

For redirection and Private routing we can no longer use `<Redirect />`, we now
have available a [`<Navigate />`](https://reactrouter.com) component.

We no longer have access to the **_match_** and **_history_** objects in our
component props. For routing parameters, we can use the `useParams` hook. To
_push_ onto the router, we can use the `useNavigate` hook instead of the
history object.

These changes simplify routing by keeping it in one place in
[`App.jsx`](client/src/App.jsx). The
[`PrivateRoute`](client/src/components/routing/PrivateRoute.jsx) component is
also simpler and no longer needs a render prop.

Moving the routes to `App.jsx` affected the styling because all routes needed
to be inside the original `<section className="container">`. Each page
component (a child of `<Route />`) now gets its own container section, so it is
not needed in `App.jsx`. In most cases, this replaces the outer `<Fragment />`.

The [`Alert`](client/src/components/layout/Alert.jsx) component also needed
different styling. Giving it a section would shift the page content, so it is
positioned with fixed styling in
[`App.css`](client/src/App.css#L610). This keeps the layout stable while alerts
appear in the top-right corner.

---

## Quick Start 🚀

Requires Node.js 22.12 or newer.

### Set up MongoDB and environment variables

For a local MongoDB on macOS with Homebrew:

```bash
brew tap mongodb/brew
brew trust --formula mongodb/brew/mongodb-community
brew trust --formula mongodb/brew/mongodb-database-tools
brew install mongodb-community
brew services start mongodb-community
```

Recent Homebrew versions refuse to install formulae from third-party taps until
they are trusted; the `brew trust` commands allow only the MongoDB server and
its required database tools from MongoDB's official tap. If
`brew services list` shows an error for `mongodb-community`, make sure no other
MongoDB process is already using port 27017.

Copy the example environment file and generate a unique signing secret:

```bash
cp .env.example .env
openssl rand -hex 32
```

Put the generated value in `JWT_SECRET` in `.env`. The example already points
`MONGO_URI` at the local database and sets `PORT=5001` to avoid conflicts with
other services that may use port 5000. The application requires a `JWT_SECRET`
of at least 32 characters. `.env` is ignored by Git; do not commit it or share
its values. `GITHUB_TOKEN` is optional and enables authenticated GitHub data.

Email verification requires `APP_URL` set to the public frontend URL and SMTP
settings: `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, and
`EMAIL_FROM`. Production requires an `https://` `APP_URL`; verification also
requires the account password, so the email link alone cannot activate an
account. Set `SMTP_SECURE=true` when the SMTP server expects an encrypted
connection from the start. Otherwise, STARTTLS is required with TLS 1.2 or
newer;
`SMTP_REQUIRE_TLS=false` can disable STARTTLS only outside production.
`SMTP_USER` and `SMTP_PASS` may both be omitted for SMTP relays without
authentication. In development, if `SMTP_HOST` is unset, the verification link
is printed to the server console; production requires SMTP configuration. New
and existing accounts must verify their email before logging in. Existing
accounts can request a link with the resend verification button on the login
page; older accounts without a pending-registration marker cannot be replaced
by a new signup. Resend requests are limited to one every five minutes per
account, and previously sent links remain valid until they expire or the account
is verified.

If the application runs behind a trusted reverse proxy, set `TRUST_PROXY` to
the proxy hop count (for example, `1`) or a trusted address/subnet. Proxy trust
is disabled by default; only enable it for proxies you control.

### Install server dependencies

```bash
npm install
```

### Install client dependencies

```bash
cd client
npm install
```

### Run both Express & React from root

```bash
set -a
source .env
set +a
npm run dev
```

Open `http://localhost:5173`. Keep this terminal open while using the app; press
Ctrl+C to stop the development servers. The Vite API proxy follows `PORT` (5000
by default). Set `API_PROXY_TARGET` in `.env` to use an API at a different URL,
or override it for one run:

```bash
API_PROXY_TARGET=https://api.example.com npm run dev
```

### Keep the development app running after closing the terminal

PM2 can keep the development servers running in the background. Install it once,
then source `.env` and start the process from the project root:

```bash
npm install --global pm2
set -a
source .env
set +a
pm2 start npm --name devconnector -- run dev
pm2 save
```

Use `pm2 logs devconnector` to view output and `pm2 stop devconnector` to stop
the app. PM2 keeps it running after the terminal closes; configure PM2 startup
separately if you also want it to restart automatically after a reboot.

### Build for production

```bash
cd client
npm run build
```

### Test production before deploy

After running a build in the client 👆, cd into the root of the project.
And run...

Linux/Unix

```bash
NODE_ENV=production node server.js
```

Windows Cmd Prompt or Powershell

```bash
$env:NODE_ENV="production"
node server.js
```

Check in browser on [http://localhost:5000/](http://localhost:5000/)

### Deploy to Heroku

If you included `config/default.json` and `config/production.json` in your
`.gitignore` file, pushing to Heroku will omit them. Heroku needs these files
for a successful build.
So how to get them to Heroku without commiting them to GitHub?

What I suggest you do is create a local only branch, lets call it _production_.

```bash
git checkout -b production
```

We can use this branch to deploy from, with our config files.

Add the config file...

```bash
git add -f config/production.json
```

This tracks the file on this branch only. **DON'T PUSH THE PRODUCTION BRANCH
TO GITHUB.**

Commit...

```bash
git commit -m 'ready to deploy'
```

Create your Heroku project

```bash
heroku create
```

And push the local production branch to the remote heroku main branch.

```bash
git push heroku production:main
```

Now Heroku will have the config it needs to build the project.

> **Don't forget to make sure your production database is not whitelisted in
> MongoDB Atlas, otherwise the database connection will fail and your app will
> crash.**

After deployment you can delete the production branch if you like.

```bash
git checkout main
git branch -D production
```

Or leave it to merge and push updates from another branch.
Make any changes you need on your main branch and merge those into your
production branch.

```bash
git checkout production
git merge main
```

Once merged, push to Heroku as above to rebuild and update your site.

---

## App Info

### Author

Lisa M Gorewit-Decker

### Version

2.0.0

### License

This project is licensed under the MIT License

[axios-interceptors]: https://github.com/axios/axios#interceptors
[moment]: https://www.npmjs.com/package/moment
[react-moment]: https://www.npmjs.com/package/react-moment
[redux-subscription]: https://github.com/lisagorewitdecker/react_devconnector_best_version/blob/main/client/src/store.js
[router-upgrade]: https://reactrouter.com/docs/en/v6/upgrading/v5
[udemy]: https://www.udemy.com/mern-stack-front-to-back/
