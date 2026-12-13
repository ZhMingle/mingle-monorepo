import React from 'react';
import './launcher.ts';
import { createRoot } from 'react-dom/client';
import DeskEntry from './DeskEntry.tsx';
import './styles.css';
import './mobile.css';
import { LanguageProvider } from './language.tsx';
createRoot(document.getElementById('root')!).render(<React.StrictMode><LanguageProvider><DeskEntry /></LanguageProvider></React.StrictMode>);
