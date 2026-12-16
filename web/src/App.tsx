import AppLocal from './AppLocal';
import AppRemoto from './AppRemoto';

/** En modo "remoto" las salidas viven en la API y se comparten por link secreto. */
export default function App() {
  return import.meta.env.VITE_MODO === 'remoto' ? <AppRemoto /> : <AppLocal />;
}
