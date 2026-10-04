import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';
import { startMonitoring } from './app/core/monitoring';

// Suivi des erreurs chargé en parallèle : il ne retarde jamais l'affichage.
void startMonitoring();
bootstrapApplication(App, appConfig).catch((err) => console.error(err));
