import { ApplicationConfig, inject, provideAppInitializer, provideZonelessChangeDetection } from '@angular/core';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideRouter } from '@angular/router';

import { routes } from './app.routes';
import { AuthService } from './core/auth/auth.service';
import { AppConfigService } from './core/config/app-config.service';
import { apiBaseUrlInterceptor } from './core/http/api-base-url.interceptor';
import { authInterceptor } from './core/http/auth.interceptor';
import { languageInterceptor } from './core/http/language.interceptor';
import { TranslationService } from './core/i18n/translation.service';
import { StoreConnectionService } from './core/system/store-connection.service';

export const appConfig: ApplicationConfig = {
  providers: [
    provideZonelessChangeDetection(),
    provideRouter(routes),
    // El interceptor de sesión va al final: para entonces la URL ya es la del backend.
    provideHttpClient(withInterceptors([apiBaseUrlInterceptor, languageInterceptor, authInterceptor])),
    // La sesión guardada y el estado de conexión necesitan la dirección del backend, así que se leen después de config.json.
    // La guarda de conexión se apoya en ese estado en la primera navegación.
    provideAppInitializer(() => {
      const config = inject(AppConfigService);
      const auth = inject(AuthService);
      const connection = inject(StoreConnectionService);
      return config.load().then(() => Promise.all([auth.restoreSession(), connection.load()]));
    }),
    // Carga el diccionario del idioma guardado antes de mostrar la aplicación.
    provideAppInitializer(() => inject(TranslationService).load()),
  ],
};
