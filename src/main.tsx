import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import {getFirebaseStatus, testFirestoreConnection} from './services/firebase';
import {logInfo, logWarn} from './services/logger';

void testFirestoreConnection()
  .then((reachable) => {
    logInfo('Startup', 'Academic attainment portal initialized.', {
      firebase: getFirebaseStatus(),
      firestoreReachable: reachable,
    });
  })
  .catch((err) => {
    logWarn('Startup', 'Non-blocking Firebase startup probe finished with warning.', {
      reason: err instanceof Error ? err.message : String(err),
    });
  });

createRoot(document.getElementById('root')!).render(<App />);

