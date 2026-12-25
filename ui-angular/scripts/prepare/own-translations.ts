/**
 * The texts that only ui-angular has, in every language of ui/src but English, which stands beside
 * the component that shows the text. They keep the terms of ui/src/i18n/.i18n.
 */
type Texts = readonly [title: string, description: string, mcpApp: string];

const KEYS = [
  "unavailablePage.title",
  "unavailablePage.description",
  "appsPage.mcpAppUnavailable",
] as const;

const TEXTS: Readonly<Record<string, Texts>> = {
  ar: [
    "غير متاح في هذا الإصدار",
    "لا يتضمن هذا الإصدار من واجهة التحكم {page} بعد.",
    "يفتح هذا الرابط تطبيقًا من خادم MCP في دردشة. لا يدعم هذا الإصدار من واجهة التحكم ذلك بعد.",
  ],
  ca: [
    "No disponible en aquesta versió",
    "Aquesta versió de la interfície de control encara no inclou {page}.",
    "Aquest enllaç obre una aplicació d’un servidor MCP en un xat. Aquesta versió de la interfície de control encara no ho pot fer.",
  ],
  de: [
    "In dieser Version nicht verfügbar",
    "Diese Version der Steuerungsoberfläche enthält {page} noch nicht.",
    "Dieser Link öffnet eine App eines MCP-Servers in einem Chat. Diese Version der Steuerungsoberfläche kann das noch nicht.",
  ],
  es: [
    "No disponible en esta versión",
    "Esta versión de la interfaz de control aún no incluye {page}.",
    "Este enlace abre una aplicación de un servidor MCP en un chat. Esta versión de la interfaz de control aún no puede hacerlo.",
  ],
  fa: [
    "در این نسخه در دسترس نیست",
    "این نسخه از رابط کاربری کنترل هنوز {page} را ندارد.",
    "این پیوند برنامه‌ای از یک سرور MCP را در یک گفتگو باز می‌کند. این نسخه از رابط کاربری کنترل هنوز نمی‌تواند این کار را انجام دهد.",
  ],
  fr: [
    "Non disponible dans cette version",
    "Cette version de l’interface de contrôle n’inclut pas encore {page}.",
    "Ce lien ouvre une application d’un serveur MCP dans une conversation. Cette version de l’interface de contrôle ne le permet pas encore.",
  ],
  hi: [
    "इस संस्करण में उपलब्ध नहीं है",
    "नियंत्रण UI के इस संस्करण में {page} अभी शामिल नहीं है।",
    "यह लिंक किसी MCP सर्वर का ऐप चैट में खोलता है। नियंत्रण UI का यह संस्करण अभी ऐसा नहीं कर सकता।",
  ],
  id: [
    "Tidak tersedia di versi ini",
    "Versi antarmuka kontrol ini belum menyertakan {page}.",
    "Tautan ini membuka aplikasi dari server MCP dalam obrolan. Versi antarmuka kontrol ini belum dapat melakukannya.",
  ],
  it: [
    "Non disponibile in questa versione",
    "Questa versione dell’interfaccia di controllo non include ancora {page}.",
    "Questo link apre un’app di un server MCP in una chat. Questa versione dell’interfaccia di controllo non può ancora farlo.",
  ],
  "ja-JP": [
    "このバージョンでは利用できません",
    "このバージョンのコントロールUIには、{page}はまだ含まれていません。",
    "このリンクは、MCP サーバーのアプリをチャットで開きます。このバージョンのコントロールUIは、まだ対応していません。",
  ],
  ko: [
    "이 버전에서는 사용할 수 없음",
    "이 버전의 제어 UI에는 아직 {page} 항목이 포함되어 있지 않습니다.",
    "이 링크는 MCP 서버의 앱을 채팅에서 엽니다. 이 버전의 제어 UI는 아직 이를 지원하지 않습니다.",
  ],
  nl: [
    "Niet beschikbaar in deze versie",
    "Deze versie van de bedieningsinterface bevat {page} nog niet.",
    "Deze link opent een app van een MCP-server in een chat. Deze versie van de bedieningsinterface kan dat nog niet.",
  ],
  pl: [
    "Niedostępne w tej wersji",
    "Ta wersja interfejsu sterowania nie zawiera jeszcze: {page}.",
    "Ten link otwiera aplikację serwera MCP w czacie. Ta wersja interfejsu sterowania jeszcze tego nie obsługuje.",
  ],
  "pt-BR": [
    "Não disponível nesta versão",
    "Esta versão da interface de controle ainda não inclui {page}.",
    "Este link abre um aplicativo de um servidor MCP em um chat. Esta versão da interface de controle ainda não consegue fazer isso.",
  ],
  ru: [
    "Недоступно в этой версии",
    "В этой версии интерфейса управления пока нет раздела «{page}».",
    "Эта ссылка открывает приложение сервера MCP в чате. Эта версия интерфейса управления пока этого не умеет.",
  ],
  sv: [
    "Inte tillgängligt i den här versionen",
    "Den här versionen av kontrollgränssnittet innehåller inte {page} än.",
    "Den här länken öppnar en app från en MCP-server i en chatt. Den här versionen av kontrollgränssnittet kan inte göra det än.",
  ],
  th: [
    "ไม่พร้อมใช้งานในเวอร์ชันนี้",
    "ส่วนติดต่อผู้ใช้สำหรับควบคุมเวอร์ชันนี้ยังไม่มี {page}",
    "ลิงก์นี้เปิดแอปของเซิร์ฟเวอร์ MCP ในแชท ส่วนติดต่อผู้ใช้สำหรับควบคุมเวอร์ชันนี้ยังทำเช่นนั้นไม่ได้",
  ],
  tr: [
    "Bu sürümde kullanılamıyor",
    "Kontrol arayüzünün bu sürümü henüz {page} içermiyor.",
    "Bu bağlantı, bir MCP sunucusunun uygulamasını sohbette açar. Kontrol arayüzünün bu sürümü bunu henüz yapamıyor.",
  ],
  uk: [
    "Недоступно в цій версії",
    "У цій версії інтерфейсу керування ще немає розділу «{page}».",
    "Це посилання відкриває застосунок сервера MCP у чаті. Ця версія інтерфейсу керування ще цього не вміє.",
  ],
  vi: [
    "Không có trong phiên bản này",
    "Phiên bản giao diện điều khiển này chưa có {page}.",
    "Liên kết này mở một ứng dụng của máy chủ MCP trong cuộc trò chuyện. Phiên bản giao diện điều khiển này chưa làm được việc đó.",
  ],
  "zh-CN": [
    "此版本中不可用",
    "此版本的控制界面尚未包含{page}。",
    "此链接会在聊天中打开 MCP 服务器的应用。此版本的控制界面尚不支持此操作。",
  ],
  "zh-TW": [
    "此版本中無法使用",
    "此版本的控制介面尚未包含{page}。",
    "此連結會在聊天中開啟 MCP 伺服器的應用程式。此版本的控制介面尚不支援此操作。",
  ],
};

export function ownTranslations(locale: string): readonly (readonly [key: string, text: string])[] {
  const texts = TEXTS[locale];
  if (!texts) {
    throw new Error(`scripts/prepare/own-translations.ts lacks the language ${locale}`);
  }
  return KEYS.map((key, index) => [key, texts[index]!] as const);
}
