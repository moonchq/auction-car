import { createRoot } from 'react-dom/client';
import { App } from './App';
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/cyrillic-400.css';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/cyrillic-500.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter/cyrillic-600.css';
import '@fontsource/inter/latin-700.css';
import '@fontsource/inter/cyrillic-700.css';
import './styles.css';
import './theme.css';
import './cosmetics.css';
import './light.css';
import { initTheme } from './theme';

initTheme();

createRoot(document.getElementById('root')!).render(<App />);
