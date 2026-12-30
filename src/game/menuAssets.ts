// Catálogo único y precarga/decodificación previa de todos los assets visuales
// del menú principal, configuración y doctrinas para evitar parpadeos o cortes negros.

export const MENU_ASSETS_URLS: readonly string[] = [
  // Fondos principales
  '/assets/aistudio/552833794_1798466599375715_8c2024d0.jpg', // Torii (menú)
  '/assets/aistudio/829959065_1798467247843073_daa036a8.jpg', // Eclipse (configuración)
  '/assets/aistudio/288188325_1798467115694516_db282582.jpg', // Catedral (doctrinas)
  '/assets/aistudio/72634522_1798489646961588_f6a1cae8.jpg', // Sangre
  '/assets/aistudio/149061504_1798489708712232_e9b9415c.jpg', // Hueso
  '/assets/aistudio/990934594_1798489740224462_c74534a1.jpg', // Vacío
  '/assets/aistudio/1058585264_1798489958220625_16772cc1.jpg', // Tormenta
  '/assets/aistudio/902987464_1798505694905894_3f632440.jpg', // Altar balanza (tienda)

  // Logotipo, divisor, trazos y moneda
  '/assets/aistudio/429408936_1798467992503292_004237d7.png',
  '/assets/aistudio/878389401_1798468731924028_e1db5501.png',
  '/assets/aistudio/945791870_1798490055387222_e7a173ce.png',
  '/assets/aistudio/239601151_1798490094058741_868cdfe6.png',
  '/assets/aistudio/742435497_1798505910526463_e4fa1b28.png', // Esquirla (moneda)

  // Manchas de tinta negra de las 4 doctrinas
  '/assets/aistudio/917488451_1798491832910965_256e4813.png',
  '/assets/aistudio/430136052_1798491913342507_e3e4abbf.png',
  '/assets/aistudio/12102123_1798491807843787_3cd4ff03.png',
  '/assets/aistudio/314141553_1798492040452387_66702004.png',

  // Iconos de navegación y sellos
  '/assets/ui/menu_doctrines.png',
  '/assets/ui/menu_shop.png',
  '/assets/ui/menu_play.png',
  '/assets/ui/menu_bestiary.png',
  '/assets/ui/menu_settings.png',
  '/assets/ui/sigil_sangre.png',
  '/assets/ui/sigil_hueso.png',
  '/assets/ui/sigil_vacio.png',
  '/assets/ui/sigil_tormenta.png',

  // Cartas rasgadas y marcos
  '/assets/ui/card_blood.png',
  '/assets/ui/card_ink.png',
  '/assets/ui/card_frame.png',

  // Iconos de las 13 mutaciones
  '/assets/ui/icon_abyssal_tongues.png',
  '/assets/ui/icon_spindle_legs.png',
  '/assets/ui/icon_frenzy_spasm.png',
  '/assets/ui/icon_chain_bolt.png',
  '/assets/ui/icon_neural_strike.png',
  '/assets/ui/icon_shadow_pulse.png',
  '/assets/ui/icon_saw_orbit.png',
  '/assets/ui/icon_rib_eruption.png',
  '/assets/ui/icon_abyss_maw.png',
  '/assets/ui/icon_ink_vortex.png',
  '/assets/ui/icon_sentinel_eye.png',
  '/assets/ui/icon_twin_echo.png',
  '/assets/ui/icon_seeker_larvae.png',
];

const decodedCache = new Map<string, HTMLImageElement>();
let preloadPromise: Promise<void> | null = null;

function loadAndDecode(url: string): Promise<void> {
  if (decodedCache.has(url)) return Promise.resolve();
  return new Promise((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    img.referrerPolicy = 'no-referrer';
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      decodedCache.set(url, img);
      resolve();
    };
    img.onload = () => {
      if (typeof img.decode === 'function') {
        img.decode().then(finish, finish);
      } else {
        finish();
      }
    };
    img.onerror = finish;
    img.src = url;
  });
}

export function preloadMenuAssets(onProgress?: (ratio: number) => void): Promise<void> {
  if (preloadPromise) {
    onProgress?.(1);
    return preloadPromise;
  }

  const total = MENU_ASSETS_URLS.length;
  let loaded = 0;

  const jobs = MENU_ASSETS_URLS.map((url) =>
    loadAndDecode(url).then(() => {
      loaded++;
      onProgress?.(Math.min(1, loaded / total));
    })
  );

  // Tope de seguridad para no dejar bloqueada la app ante una red muy lenta
  const safetyTimeout = new Promise<void>((resolve) => {
    window.setTimeout(() => {
      onProgress?.(1);
      resolve();
    }, 6000);
  });

  preloadPromise = Promise.race([Promise.all(jobs).then(() => undefined), safetyTimeout]);
  return preloadPromise;
}
