# Getting Started with Create React App

## FiruApp frontend engineer course

The project includes a practical course based on the active dashboard code:

- [Course home](frontend-course/README.md)
- [Dashboard execution trace](frontend-course/00-dashboard-execution.md)
- [Frontend engineer path](frontend-course/frontend-engineer-path.md)
- [Drag-and-drop exercises](frontend-course/drag-and-drop-exercises.md)

The course follows the real route from login to FiruappDashboard, then explains components, state, API effects, data mapping, filters, routing, Leaflet, WebSockets, and drag-and-drop practice.

This project was bootstrapped with [Create React App](https://github.com/facebook/create-react-app).

## Available Scripts

In the project directory, you can run:

### `npm start`

Serves the production build locally.\
Open [http://localhost:3000](http://localhost:3000) to view it in your browser.

Build the app first with `npm run build`.

### `npm run dev`

Runs the app in development mode with the Create React App dev server.\
The page will reload when you make changes.

### `npm test`

Launches the test runner in the interactive watch mode.\
See the section about [running tests](https://facebook.github.io/create-react-app/docs/running-tests) for more information.

### `npm run build`

Builds the app for production to the `build` folder.\
It correctly bundles React in production mode and optimizes the build for the best performance.

The build is minified and the filenames include the hashes.\
Your app is ready to be deployed!

See the section about [deployment](https://facebook.github.io/create-react-app/docs/deployment) for more information.

## APK Android de Firuapp

Cada `push` a `main` ejecuta [Firuapp Android](.github/workflows/android-apk.yml).
En GitHub, abre **Actions → Firuapp Android → ejecución → Artifacts** y descarga
**Firuapp.apk**. También puedes usar **Run workflow** sin subir cambios.
El archivo queda disponible durante 14 días. No se publica en Google Play.

Es una compilación de prueba (`com.firuapp.app.debug`) firmada con la clave
temporal de cada máquina de GitHub. Si Android rechaza una actualización por
diferencia de firma, desinstala la versión de prueba anterior e instala el APK
nuevo. Esto borra la sesión y los datos locales de esa instalación.

### Reproducir la compilación en local

Desde la raíz, con Node 24, JDK 21 y Android SDK 36 (Build Tools 35.0.0 y 36.0.0),
configura `JAVA_HOME` y `ANDROID_HOME` y ejecuta en macOS o Linux:

```sh
npm ci
npm ci --prefix mobile
npm --prefix mobile run sync
cd mobile/android
./gradlew --no-daemon :app:assembleDebug
```

El archivo queda en `mobile/android/app/build/outputs/apk/debug/app-debug.apk`.
Para validar una instalación, inicia sesión, abre el mapa y prueba el botón
de ubicación tanto al aceptar como al rechazar el permiso.

Capacitor empaqueta los archivos de `mobile/www/` dentro del APK. La WebView
usa el origen HTTPS `firuappfe-production.up.railway.app` permitido por el backend
para CORS y los enlaces compartidos. La API y SockJS se conectan a
`https://firuappbe-production.up.railway.app`. Si cambian los dominios, revisa
[`mobile/capacitor.config.json`](mobile/capacitor.config.json) y
[`mobile/build-web.mjs`](mobile/build-web.mjs).

## Railway deployment

The root React app still builds to `build/`. The Capacitor project in `mobile/` has
its own dependencies and build output. Railway only needs the root project.

Use these settings for the root app:

- Build command: `npm run build`
- Start command: `npm start`

Required environment for a separate backend service:

- `REACT_APP_API_URL=https://your-backend-service.up.railway.app`

Optional if SockJS is hosted somewhere else:

- `REACT_APP_WS_URL=https://your-backend-service.up.railway.app`

Notes:

- `npm start` now serves the compiled `build/` output and falls back to `index.html` for React Router routes.
- If your frontend and backend are behind the same Railway domain, you can leave `REACT_APP_API_URL` unset and use same-origin `/api/...` requests in production.

### `npm run eject`

**Note: this is a one-way operation. Once you `eject`, you can't go back!**

If you aren't satisfied with the build tool and configuration choices, you can `eject` at any time. This command will remove the single build dependency from your project.

Instead, it will copy all the configuration files and the transitive dependencies (webpack, Babel, ESLint, etc) right into your project so you have full control over them. All of the commands except `eject` will still work, but they will point to the copied scripts so you can tweak them. At this point you're on your own.

You don't have to ever use `eject`. The curated feature set is suitable for small and middle deployments, and you shouldn't feel obligated to use this feature. However we understand that this tool wouldn't be useful if you couldn't customize it when you are ready for it.

## Learn More

You can learn more in the [Create React App documentation](https://facebook.github.io/create-react-app/docs/getting-started).

To learn React, check out the [React documentation](https://reactjs.org/).

### Code Splitting

This section has moved here: [https://facebook.github.io/create-react-app/docs/code-splitting](https://facebook.github.io/create-react-app/docs/code-splitting)

### Analyzing the Bundle Size

This section has moved here: [https://facebook.github.io/create-react-app/docs/analyzing-the-bundle-size](https://facebook.github.io/create-react-app/docs/analyzing-the-bundle-size)

### Making a Progressive Web App

This section has moved here: [https://facebook.github.io/create-react-app/docs/making-a-progressive-web-app](https://facebook.github.io/create-react-app/docs/making-a-progressive-web-app)

### Advanced Configuration

This section has moved here: [https://facebook.github.io/create-react-app/docs/advanced-configuration](https://facebook.github.io/create-react-app/docs/advanced-configuration)

### Deployment

This section has moved here: [https://facebook.github.io/create-react-app/docs/deployment](https://facebook.github.io/create-react-app/docs/deployment)

### `npm run build` fails to minify

This section has moved here: [https://facebook.github.io/create-react-app/docs/troubleshooting#npm-run-build-fails-to-minify](https://facebook.github.io/create-react-app/docs/troubleshooting#npm-run-build-fails-to-minify)
