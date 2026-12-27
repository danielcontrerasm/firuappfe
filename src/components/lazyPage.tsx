import React from "react";

export function lazyPage<Props extends object>(load: () => Promise<{ default: React.ComponentType<Props> }>) {
  return React.lazy<React.ComponentType<Props>>(() => load().catch(() => ({
    // An open tab may still refer to a chunk removed by a new deployment.
    // Reload only on request, so an offline user never gets stuck in a loop.
    default: PageLoadFailure,
  })));
}

function PageLoadFailure() {
  return (
    <div role="alert">
      <p>No se pudo cargar esta pantalla. Revisa tu conexión y vuelve a intentarlo.</p>
      <button type="button" onClick={() => window.location.reload()}>Recargar página</button>
    </div>
  );
}
