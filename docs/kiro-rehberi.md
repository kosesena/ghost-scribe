# Kiro Rehberi: Ghost Scribe için özellik özellik çalışma notları

Hazırlanma: 26 Kasım 2026. Kaynak: kiro.dev belgeleri, kiro.dev blog/changelog ve Kiroween 2026 Devpost sayfaları (en altta "Kaynaklar"). Sayfada yazmayan hiçbir özellik eklenmedi; belge bir konuda sessizse "sayfa söylemiyor" diye not edildi. Alıntılar 15 kelimeyi geçmiyor.

"Ghost Scribe'da" satırları şu bilinen duruma göre yazıldı: `.kiro/specs/ghost-scribe` (requirements/design/tasks), üç steering dosyası (product, tech, structure), `.kiro/hooks` altında üç adet `*.kiro.hook` (IDE 0.x biçimi: `when.type: fileEdited`, `then.type: runCommand/askAgent`), `.kiro/settings/mcp.json` içinde `fetch` MCP sunucusu, `.kiro/agents/ghost-scribe.json` (CLI 2.x alanları: `tools`, `allowedTools`, `includeMcpJson`, `resources`) ve `scripts/kiro-drive.py` ile `kirocrew chat` sürmek.

---

## 0. En önemli bulgu (önce bunu oku)

Kiro, IDE 1.0 ve CLI V3 ile yapılandırma biçimlerini değiştirmiş. Ghost Scribe'ın iki dosyası **eski biçimde**:

1. **Hook'lar:** IDE 1.0, `.hook` biçimini v1 JSON biçimiyle değiştirmiş. Eski hook'lar Agent Hooks panelinde bir "upgrade" rozetiyle görünüyor ve **taşınana kadar çalışmıyor** (kaynak: `/docs/ide/whats-new-v1/`). Yeni hook'lar `.kiro/hooks/<id>.json` dosyalarında, `"version": "v1"` ve PascalCase tetikleyicilerle yazılıyor. Yani bugünkü `*.kiro.hook` dosyaları güncel IDE'de muhtemelen ateşlenmiyor; CLI V3 de `.kiro/hooks/*.json` okuyor (uzantı `.kiro.hook`, `.json` değil).
2. **Ajan:** `allowedTools` ve `toolsSettings` CLI 2.x alanları. Sayfaya göre CLI V3, `permissions` bloğu olmadan `allowedTools` içeren bir JSON profili `/upgrade-agent` dönüştürene kadar **atlıyor** (kaynak: `/docs/custom-agents/configuration-reference/`). V3 açılışta ajanları otomatik yükseltebiliyor (`chat.enableAutoAgentUpgrade` false değilse), ama repo içindeki dosya eski kalıyor. Ayrıca `fs_read`, `fs_write`, `execute_bash` adları 2.x takma adları; güncel adlar `read`, `write`, `shell` (kaynak: `/docs/reference/built-in-tools/`).

Jüri `.kiro` klasörüne bakıyor ve "Kiro özelliklerini derin anlama" puanlıyor (bölüm 3). Eski biçimde dosyalar bu puanı zayıflatabilir; ayrıntılı öneriler ilgili bölümlerde.

---

## 1. Ürün ailesine genel bakış

Kiro, ana sayfada kendini "agentic engineering system" olarak tanıtıyor: ajanlar yerelde ya da bulutta işi planlıyor, yapıyor, gözden geçiriyor ve doğruluyor. Bütün yüzeyler aynı **ajan harness**'ına (sohbeti, araç çalıştırmayı, bağlamı, izinleri ve model çağrılarını yöneten ayrı bir süreç) bağlanan ön yüzler ve aralarındaki protokol ACP (Agent Client Protocol). Bu yüzden `.kiro/` yapılandırması yüzeyler arasında taşınıyor. Yüzeyler şunlar: **Kiro IDE** (1.x; inline diff, checkpoint, spec panelleri, Agent Focus Mode), **Kiro for VS Code** eklentisi (19 Kas 2026; chat, spec oturumları, CodeLens'ten görev çalıştırma), **Kiro CLI** (`kiro-cli`, 3.0'dan beri varsayılan V3; terminal arayüzü, headless/CI modu), **Kiro Web** (tarayıcıda bulut oturumları, GitHub/GitLab bağlantısı, PR teslimi, zamanlanmış görevler), **Kiro Mobile** (telefondan oturum başlatma ve yönlendirme) ve **Kiro Crew** (kendi makinende çalışan, açık kaynak, kalıcı kişisel ajan; `kirocrew` komutu, Gateway, botlar, conductor mode, Task Runner, Slack/Telegram vb. kanallar). JetBrains ve Zed de ACP ile bağlanabiliyor. Ortak özellikler: specs, steering, hooks, MCP, permissions, custom agents, workflows, skills, powers, memory, compaction, checkpoints, `.kiroignore`, sandbox, cloud sessions.

---

## 2. Özellikler

### 2.1 Specs (spec-driven development)

- **Ne:** Bir özelliği ya da hatayı fikirden uygulama planına götüren yapılandırılmış belgeler.
- **Dosyalar:** Feature spec üç dosya üretir: `requirements.md` (user story + kabul kriterleri), `design.md` (mimari, sequence diyagramları, veri akışı, hata yönetimi, test stratejisi), `tasks.md` (izlenebilir görevler). Bugfix spec'te `requirements.md` yerine `bugfix.md` var (mevcut davranış, beklenen davranış, değişmemesi gereken davranış). Konum: VS Code sayfası `.kiro/specs` diyor; yapılandırma sayfası `specs/`'in yalnızca proje kapsamında olduğunu söylüyor.
- **Biçim:** `requirements.md` EARS notasyonu kullanır: "WHEN [koşul] THE SYSTEM SHALL [davranış]".
- **Türler:** Feature (Requirements-First ya da Design-First), Bugfix, Quick Spec (üç belgeyi onay kapısı olmadan tek geçişte üretir), Plan mode. Ek araçlar: **Analyze Requirements** (tasarıma geçmeden tutarsızlık, belirsizlik, çelişki ve boşluk taraması; IDE + CLI) ve **Correctness** (property-based testing, yalnızca IDE).
- **Görev çalıştırma:** Görevler tek tek ya da hepsi birden çalıştırılır. "Hepsini çalıştır" denince Kiro bağımlılık grafiği kurup görevleri **dalgalar** (wave) halinde paralel koşturur. IDE'de her aşama belgesi floating **Review** düğmesiyle Markdown Review'da satır içi yorumlanabiliyor.
- **Örnek:**
  ```markdown
  ## Requirement 1
  WHEN the doctor says a drug the patient is allergic to THE SYSTEM SHALL show an allergy warning.
  ```
- **Sınırlar:** Sayısal kota yok. PBT yalnızca IDE'de; Analyze Requirements Web/Mobile'da yok. Mobile'da `bugfix.md` görünmüyor.
- **Ghost Scribe'da: kullanılıyor.** EARS kalıpları açıkça tanımlanmış, `[PBT]` işaretleri var, `tasks.md`'de yaklaşık 140 görev kutusu var. **Öneri:** (a) Yaşanan bir hatayı (örneğin log-25 gateway düzeltmesi) bir **Bugfix spec** (`bugfix.md`) olarak yazmak; jüriye üç spec türünden ikisini göstermiş olursun. (b) Analyze Requirements'ı çalıştırıp çıktısını yazıya koymak. (c) Yazıda "spec vs vibe coding" karşılaştırması yapmak; Devpost bunu açıkça soruyor.

### 2.2 Correctness (property-based testing)

- **Ne:** Kiro EARS gereksinimlerini "her geçerli girdi için doğru olmalı" türünden özelliklere (property) çeviriyor, tasarım aşamasında testleri üretiyor, rastgele çok sayıda girdi deniyor ve başarısız durumu **shrinking** ile en küçük örneğe indiriyor. Bir özelliğin üzerine gelince bağlı olduğu gereksinim ve görev görünüyor.
- **Sınırlar:** Yalnızca IDE. Sayfa ispat değil "kanıt" olduğunu söylüyor; zayıf bir özellik geçip gerçek hatayı kaçırabilir. Üretilen testlerin hangi dosyaya yazıldığını sayfa söylemiyor.
- **Ghost Scribe'da: kısmen.** PBT, fast-check ile ve `// Req 6.3` gibi izlenebilir biçimde elle kurulmuş; `check:pbt` betiği de bunu denetliyor. Kiro'nun IDE'deki Correctness akışının kullanıldığına dair bilinen bir iz yok. **Öneri:** Yazıda PBT'nin yakaladığı somut bir hatayı anlat; Devpost "PBT unit test'in kaçırdığını yakaladı mı?" diye soruyor. IDE açılabiliyorsa bir gereksinim için Kiro'nun Correctness akışını deneyip ekran görüntüsünü ekle.

### 2.3 Steering

- **Ne:** Ajanın her etkileşimde (ya da koşullu) okuduğu proje bağlamı ve kuralları.
- **Konum:** Çalışma alanı `.kiro/steering/`, global `~/.kiro/steering/`. Çakışmada çalışma alanı kazanır. Varsayılan üçlü: `product.md`, `tech.md`, `structure.md`.
- **Inclusion modları (front matter, dosyanın ilk içeriği olmalı):** `always` (varsayılan), `fileMatch` (+ `fileMatchPattern`, tek desen ya da dizi), `manual` (`#dosya-adı` ile ya da slash komutu olarak), `auto` (`name` + `description` zorunlu; istek açıklamayla eşleşince yüklenir).
  ```yaml
  ---
  inclusion: fileMatch
  fileMatchPattern: "shared/rules.ts"
  ---
  ```
- **Dosya referansı:** `#[[file:docs/ASSEMBLYAI.md]]`; IDE ve CLI V3'te satır aralığı (`#[[file:x:10-40]]`) ve `#[[folder:x]]` da var. Çözülemeyen referans görünür bir işaretle gösterilir.
- **AGENTS.md:** Workspace kökü ve alt dizinlerdeki `AGENTS.md` her zaman dahil edilir; inclusion modu desteklemez.
- **Sınırlar:** CLI V1/V2 yalnızca `always` dosyalarını otomatik yükler. Custom agent'lar steering'i otomatik **almaz**; `resources` ile eklenmesi gerekir. Steering'e sır konmamalı. IDE 1.0'da `manual` steering dosyaları `/<dosya-adı>` slash komutu olarak çalışıyor (eski `userTriggered` hook'ların yerine önerilen yol).
- **Ghost Scribe'da: kullanılıyor (yalnızca `always`).** Ajan `resources: ["file://.kiro/steering/**/*.md"]` ile steering'i doğru biçimde alıyor. **Öneri:** (a) `shared/rules.ts` için `fileMatch` bir `rules-safety.md` steering dosyası (kural tablosuna dokunurken kaynak zorunluluğu). (b) `tech.md` içindeki AssemblyAI ayrıntısını `#[[file:docs/ASSEMBLYAI.md]]` referansına çevirmek. (c) Bir `manual` steering dosyası (örneğin `/demo-check`) ile tek tuşluk iş akışı. Böylece dört moddan en az üçü görünür olur.

### 2.4 Hooks

- **Ne:** Olaylara (dosya kaydetme, araç çağrısı, oturum başlangıcı/sonu vb.) bağlı otomatik eylemler.
- **Konum ve biçim (IDE 1.0 / CLI V3):** `.kiro/hooks/<id>.json` (kebab-case önerilir), CLI V3'te global `~/.kiro/hooks/`. Hook'lar oturum açılınca kendiliğinden etkinleşir. Şema alanları: `version` (`"v1"`), `hooks[]` içinde `name`, `description`, `trigger`, `matcher` (dosya olaylarında yol regex'i; araç olaylarında araç ID'si, kategori, `@mcp`, `@<server>`, regex), `action.type` (`"command"` ya da `"agent"`), `action.command` / `action.prompt`, `timeout` (varsayılan 60 sn, `0` kapatır), `enabled`, `confirm` (yalnızca `Stop`).
- **Tetikleyiciler (`/docs/hooks/types/`):** `PromptSubmit`, `AgentStop`, `SubagentStop` (CLI V3), `SessionStart` (eski adı `agentSpawn`), `SessionEnd` (CLI V3), `PreCompact`/`PostCompact`, `PreToolUse` (engelleyebilir, `updatedInput` ile girdiyi yeniden yazabilir), `PermissionRequest`, `PostToolUse`, `FileCreate`/`FileSave`/`FileDelete`, `PreTaskExecution`/`PostTaskExecution` (spec görevleri), `Manual`. Not: geçiş sayfası aynı olaylar için `PostFileSave`, `PostFileCreate`, `PreTaskExec`, `Stop`, `UserPromptSubmit` adlarını kullanıyor ve genel sayfadaki lint örneği `PostFileSave` kullanıyor. Belgeler arasında adlandırma tutarsız; IDE'de "Ask Kiro to create a hook" ile üretip çıkan adı kullanmak en güvenlisi.
- **Önemli davranış:** Dosya tetikleyicileri **yalnızca ajanın yaptığı değişikliklerde** ateşlenir; editörde elle yapılan değişiklikler tetiklemez.
- **Eylemler (`/docs/hooks/actions/`):** Shell Command: çıkış kodu 0 ise stdout ajan bağlamına eklenir; başka kodda stderr ajana gider; `PreToolUse` ve `PromptSubmit` için engelleme yapar; LLM kullanmadığı için kredi harcamaz. Agent Prompt: yeni bir ajan döngüsü başlatır, kredi harcar.
- **Örnek (v1):**
  ```json
  {
    "version": "v1",
    "hooks": [
      {
        "name": "patient-saved-synthetic-check",
        "trigger": "PostFileSave",
        "matcher": "data/patients/.*\\.json$",
        "action": { "type": "command", "command": "npx vitest run tests/synthetic.test.ts" }
      }
    ]
  }
  ```
- **0.x'ten geçiş:** `fileEdited` → `PostFileSave`, `fileCreated` → `PostFileCreate`, `agentSpawn` → `SessionStart`, `agentStop` → `Stop`, `promptSubmit` → `UserPromptSubmit`, `preTaskExecution` → `PreTaskExec`; `when`/`then` yerine `trigger`/`matcher`/`action`. IDE'de her eski hook'taki upgrade rozetine tıklayarak taşınıyor. `askAgent` → `agent`, `runCommand` → `command` eşlemesini sayfa açıkça yazmıyor (UI etiketleri "Ask Kiro" ve "Run Command"); taşıma sonucunu kontrol et.
- **Ghost Scribe'da: kısmen (eski biçim).** Üç hook doğru fikirleri kapsıyor (sentetik veri testi, PBT atıf denetimi, kural kaynağı denetimi), ama `.kiro.hook` 0.x biçiminde ve IDE 1.0 bunları taşınana kadar çalıştırmıyor. **Öneri:** (a) Üçünü v1 JSON'a çevirmek (IDE upgrade rozeti ya da elle `.kiro/hooks/*.json`). (b) Yeni bir `PreToolUse` hook'u ile `shell` ya da `write` çağrılarında `.env.local` ve `shared/rules.ts` dışı uyarı değişikliklerini engellemek. Bu, "uyarılar yalnızca rules.ts'ten gelir" kuralını makineye bağlar. (c) `PostTaskExecution` ile her spec görevinden sonra `npm test`. (d) `SessionStart` ile `git status` ve demo durumunu bağlama eklemek. (e) Yazıda hook'ların neyi yakaladığını somut anlatmak; Devpost bunu soruyor.

### 2.5 MCP (Model Context Protocol)

- **Konum:** Çalışma alanı `.kiro/settings/mcp.json`, kullanıcı `~/.kiro/settings/mcp.json`. İkisi birleşir; çalışma alanı kazanır; ajan içindeki `mcpServers` ikisinin de önündedir. Kaydedince sunucular yeniden bağlanır.
- **Alanlar:** Yerel: `command`, `args`, `env` (`${VAR}` yalnızca onaylanırsa açılır), `disabled`, `autoApprove` (`"*"` hepsi), `disabledTools`, `timeout` (yalnızca CLI). Uzak: `url`, `headers`, `oauth` (`clientId`, `redirectUri`, `mode` vb.), `oauthScopes`.
- **Yerel ve uzak:** stdio ve HTTP/SSE her dört yüzeyde çalışıyor. OAuth IDE ve CLI'da var; Web ve Mobile'da yalnızca Powers üzerinden.
- **Prompt ve kaynaklar:** Sunucunun prompt ve resource'ları sohbette `#` ile çağrılır (IDE, CLI, Web).
- **Sınırlar:** Sunucu öneki dahil araç adı en fazla 64 karakter; açıklaması boş araçlar dışarıda kalır; 10.000 karakteri aşan açıklama uyarı verir. Yalnızca güvendiğin sunucuyu kur.
- **Ghost Scribe'da: kullanılıyor.** `fetch` (uvx mcp-server-fetch), `autoApprove: []`, ajan `includeMcpJson: true` ve `@fetch`. **Öneri:** Yazıda fetch'in hangi FDA etiketini doğrulamak için kullanıldığını gösteren bir log alıntısı koy; Devpost "MCP olmadan zor ya da imkânsız olan neydi?" diye soruyor. Ajanda tam seçici kullanılabilir (`@fetch/fetch`). Crew, `mcp.honour_auto_approve` ile sahibin yazdığı `autoApprove` listelerine uyuyor.

### 2.6 Custom agents (özel ajanlar)

- **Konum ve biçim:** `.kiro/agents/<ad>.json` ya da `.md` (proje; yalnızca güvenilen çalışma alanında yüklenir), `~/.kiro/agents/` (global). Aynı adda proje ajanı kazanır. Alt klasör adı ajan adına girer (`team/planner`).
- **Güncel alanlar:** `name`, `description`, `prompt` (metin ya da `file://`), `tools` (`read`, `write`, `shell`, `web`, `subagent` etiketleri; `@server`, `@server/tool`, `@builtin`, `@mcp`, `*`), `excludedTools`, `permissions.rules[]` (`capability`, `match`, `effect`: allow/ask/deny, `exclude`), `mcpServers`, `includeMcpJson`, `includePowers`, `resources` (`file://`, `skill://`, `knowledgeBase`), `hooks` (PascalCase dizi), `model`, `welcomeMessage`.
- **Eski (CLI 2.x) alanlar:** `allowedTools`, `toolsSettings`, `toolAliases`, `keyboardShortcut`. V3, `permissions` olmadan `allowedTools` içeren JSON profili `/upgrade-agent` çalışana kadar atlıyor; dönüştürücü eskisini `<dosya>.json.bak` olarak yedekliyor.
- **Örnek (Ghost Scribe için güncel biçim taslağı):**
  ```json
  {
    "name": "ghost-scribe",
    "description": "Builds Ghost Scribe from its spec; warnings only from shared/rules.ts.",
    "prompt": "file://./ghost-scribe.prompt.md",
    "tools": ["read", "write", "shell", "@fetch"],
    "permissions": {
      "rules": [
        { "capability": "shell", "match": ["npx vitest *", "npm run *", "npm test"], "effect": "allow" },
        { "capability": "fs_write", "match": ["**/.env*"], "effect": "deny" },
        { "capability": "shell", "match": ["git push*"], "effect": "deny" }
      ]
    },
    "includeMcpJson": true,
    "resources": ["file://.kiro/steering/**/*.md", "skill://.kiro/skills/**/SKILL.md"],
    "hooks": [{ "name": "status", "trigger": "SessionStart", "action": { "type": "command", "command": "git status --short" } }],
    "welcomeMessage": "Ghost Scribe agent ready. Spec: .kiro/specs/ghost-scribe."
  }
  ```
- **Yüzeyler:** IDE ve CLI'da birincil ajan seçilebiliyor; Web ve Mobile'da yalnızca sub-agent olarak çağrılabiliyor.
- **Ghost Scribe'da: kısmen (eski alanlar).** Fikir doğru (steering'i `resources` ile alıyor, MCP dahil), ama `allowedTools` ve 2.x araç adları var, `permissions` yok. **Öneri:** `/upgrade-agent` çalıştırıp çıkan dosyayı commit'lemek ya da yukarıdaki biçime elle geçmek. `.env.local` ve git yasağını prompt'tan `permissions` deny kurallarına taşımak "söylenen kural" yerine "zorlanan kural" olur. Ayrıca ikinci bir ajan (örneğin salt okur `rules-reviewer`) ekleyip sub-agent olarak kullanmak (2.7).

### 2.7 Sub-agents (alt ajanlar)

- **Ne:** Ana ajanın işi ayrı bağlam pencereli ajanlara devretmesi; paralel çalışabilir, bağımlılık grafiği kurulabilir.
- **Nasıl:** Doğal dille ("Use the code-reviewer agent to ...") ya da `description`'a göre ajanın kendi seçimiyle. Orkestratörün `tools` listesinde `subagent` (ya da V3'te `subagent/<ad>`) olmalı; istemsiz başlatma için `capability: "subagent"` allow kuralı.
- **Sınırlar:** Sub-agent çağrıları ebeveyn politikasıyla da denetlenir ve sıkı olan geçerli olur. Steering, MCP ve dosya erişimi paylaşılır. Görev grafiği başladıktan sonra değişmez. `max_iterations` 1–10. Bilinmeyen ajan adı varsayılana düşmez, hata verir.
- **Ghost Scribe'da: yok.** **Öneri:** `rules-reviewer` adlı salt okur bir ajan (`tools: ["read", "@fetch"]`) ve ana ajanda `subagent/rules-reviewer`. `rules.ts` değişince kaynakları bu ajan denetlesin; yazar ve denetleyici ayrılmış olur.

### 2.8 Permissions ve izin modları (Supervised / Accept file changes / Approve for me)

- **Kural dosyaları:** Kullanıcı `~/.kiro/settings/permissions.yaml`; çalışma alanı `~/.kiro/workspace-roots/<hash>/permissions.yaml` (bilerek repo dışında; klonlanan repo kural enjekte edemesin diye). Ajan profilindeki `permissions` bloğu repoda durabilir.
- **Capability'ler:** `fs_read`, `fs_write`, `shell`, `web_fetch`, `web_search`, `mcp`, `subagent`, `skill`, `power`, `context`, `diagnostics`, `sandbox_network`; meta: `all`, `builtin`, `filesystem`.
- **Etkiler ve öncelik:** deny > ask > allow > evaluate. Herhangi bir kapsamdaki deny her allow'u yener.
- **Korunan yollar:** `.kiro/settings/`, `.kiroignore` vb. yazma her zaman reddedilir; `.git/**`, `.kiro/agents|hooks|workflows|powers` yazma her zaman sorar.
- **Modlar (IDE/Web):** **Supervised** (dosya düzenleyen her turdan sonra onay bekler), **Accept file changes** (IDE 1.4.154 öncesinde adı Autopilot; dosyaları sormadan değiştirir, komutlar yine sorar), **Approve for me** (kuralların çözmediğini bir sınıflandırıcı onaylar). Ayar: `kiroAgent.agentAutonomy`. Güvenlik sayfası Supervised'ın bir güvenlik kontrolü olmadığını, kod inceleme akışı olduğunu söylüyor.
- **Sınırlar:** Shell/web/MCP desenleri yalnızca `*` destekliyor. `a && b` parçalara bölünerek denetleniyor. Headless çalışmada her `ask` deny sayılıyor.
- **Ghost Scribe'da: yok (repoda görünür değil).** `allowedTools` eski karşılığı. **Öneri:** 2.6'daki `permissions` bloğu. Yazıda hangi modda çalıştığını (pty ile Crew sürerken onay davranışı) bir cümleyle belirt.

### 2.9 Skills

- **Ne:** Açık "Agent Skills" standardına uyan, gerektiğinde yüklenen talimat paketleri (betik ve şablon da içerebilir).
- **Konum:** `.kiro/skills/<ad>/SKILL.md` (proje), `~/.kiro/skills/<ad>/SKILL.md` (global). Front matter: `name` (klasör adıyla aynı, en fazla 64 karakter), `description` (en fazla 1.024 karakter), isteğe bağlı `license`, `compatibility`, `metadata`. Ayrıntı `references/` altına konur.
- **Etkinleşme:** Başta yalnızca ad ve açıklama okunur; istek eşleşince tamamı yüklenir; `/<ad>` ile doğrudan da çağrılır.
- **Sınırlar:** Custom agent'lar skill'leri varsayılan olarak yüklemez; `resources` içine `skill://` eklemek gerekir. Global skill'ler Web/Mobile'da yok.
- **Ghost Scribe'da: yok.** **Öneri:** `.kiro/skills/rule-source-audit/SKILL.md` (her kuralın FDA/standart kaynağını fetch ile doğrulama adımları, `references/` altında kaynak listesi) ve `.kiro/skills/demo-visit/SKILL.md` (sentetik ziyaret ekleme adımları). Bugün `askAgent` hook'unun uzun prompt'u aslında bir skill adayı.

### 2.10 Powers

- **Ne:** Araçları (MCP), iş akışlarını ve iyi uygulamaları paketleyip konuşmadaki anahtar kelimelere göre dinamik yükleyen paketler.
- **Yapı (Agent Plugins biçimi):** `plugin.json` (zorunlu: `$schema`, `name`, `version`, `description`, `author`, `keywords`), isteğe bağlı `skills/` ve `mcp.json`. Eski `POWER.md` biçimi hâlâ çalışıyor ama yeni power'lar plugin biçimini kullanmalı.
- **Kurulum:** kiro.dev/powers kataloğundan, GitHub'dan ya da IDE'de "Add Custom Power → Import power from a folder". Global konum `~/.kiro/powers/` (proje karşılığı yok).
- **Yüzeyler:** IDE, CLI v3, Web, Mobile'da kullanılıyor; oluşturma IDE ve CLI v3'te. Crew 0.13+ `~/.kiro/powers` altındakileri yalnızca listeliyor; skill ve MCP'leri oturumlara henüz ulaşmıyor.
- **Ghost Scribe'da: yok.** **Öneri:** Devpost "Which powers did you leverage" diye soruyor. Seçenekler: (a) katalogdan ilgili bir power'ı gerçekten kullanmak; (b) repoda `powers/ghost-scribe-rules/` altında `plugin.json` + `skills/` + `mcp.json` (fetch) ile küçük bir power yazıp IDE'de klasörden içe aktarmak ve keywords olarak "interaction", "allergy", "FDA label" vermek. Kullanılmadıysa yazıda iddia etme.

### 2.11 Workflows

- **Ne:** Bir ajan ekibinin çalıştırdığı plan. Her adım taze bağlamlı kendi oturumunda koşar; sıra, döngü ve paralel dal destekler; arka planda çalışır.
- **Konum ve biçim:** `.kiro/workflows/*.workflow.json|yaml|yml`, ya da `~/.kiro/workflows/`. Alanlar: `name`, `steps`, `description`, `inputs`, `modelId`, `effortLevel`. Düğüm tipleri: `step` (`id`, `agent`, `prompt`), `sequence`, `repeat` (`maxIterations`, `onMaxIterations` zorunlu), `parallel` (`branches`, `joinPolicy`), `watch` (`handler`: `github-pr` ya da `command`; `idleTimeoutSec`). Adımın ajanı `wf-coder`/`wf-planner` gibi bir workflow ajanı ya da `.kiro/agents/` içindeki bir ajan olmalı. Çalıştırmadan önce `validate_workflow`.
- **Çağırma:** CLI `/workflow run`, IDE `/workflow-run` (IDE'de Workspace Configuration'da Workflows açılmalı). Hazır olanlar: `investigate`, `feature-pipeline`, `publish-pr`.
- **Sınırlar:** Tek oturumdan daha çok token harcar. PR'ları birleştirmez. Güvenilmeyen çalışma alanında proje tarifleri yüklenmez.
- **Ghost Scribe'da: yok.** **Öneri:** `.kiro/workflows/rule-change.workflow.json`: `step` (coder `shared/rules.ts`'i değiştirir) → `step` (ayrı oturumda `rules-reviewer` kaynakları denetler) → en fazla 3 kez `repeat`. Sayfaya göre gözden geçiren ajan yazarın akıl yürütmesini devralmıyor; bu tam da güvenlik iddiasına uyuyor.

### 2.12 Kiro CLI (V3) ve headless mod

- **Ne:** `kiro-cli`; 3.0.0'dan beri V3 varsayılan (`--v2` ile eskiye dönülür). IDE ve Web ile aynı harness'ı kullanır. V3'te yeni olanlar: Specs, capability tabanlı izinler, gelişmiş hook'lar, Workflows, Tangent dalları. `/checkpoint` yerine `/rewind` geldi; `use_aws` kaldırıldı.
- **Yükseltme:** `kiro-cli --version` 3.x olmalı; V3 oturumunda `/upgrade-agent`.
- **Headless:** `kiro-cli chat --no-interactive "..."` ya da stdin; `--agent`, `--model`, `--effort`, `--mode default|spec`, `--trust-tools=<ids>` (tercih edilen) / `--trust-all-tools`, `--output-format stream-json`, `--require-mcp-startup`, `--cloud --repo`. Kimlik: kayıtlı giriş ya da `KIRO_API_KEY`. Çıkış kodları: 0 başarı, 1 genel hata, 3 gerekli MCP başlamadı, 4 ajan ya da mod yok.
- **Sınırlar:** Oturum ortasında girdi yok. Headless'ta `ask` deny sayılır.
- **Ghost Scribe'da: yok (doğrudan).** Ajan dosyası CLI biçiminde ama sürüş `kirocrew chat` ile. **Öneri:** CI için `.github/workflows` içinde `kiro-cli chat --v3 --no-interactive --agent ghost-scribe --trust-tools=read,grep "Review shared/rules.ts sources"` adımı. Kiro topluluk sayfası resmi bir "Kiro GitHub action" da listeliyor.

### 2.13 Kiro Crew

- **Ne:** Kendi donanımında çalışan, açık kaynak, kalıcı kişisel ajan. Gateway ajan çalışma zamanını yürütür ve panoyu `http://localhost:5476` adresinde sunar. Masaüstü uygulaması (macOS/Windows/Linux), web panosu, CLI ve Slack, Discord, Telegram, Teams, Webex, WeCom, WeChat, WhatsApp, iMessage, Feishu kanalları var. Kurulum: masaüstü uygulaması ya da `curl -fsSL https://download.crew.kiro.dev/cli.sh | sh`.
- **`kirocrew` CLI:** `chat` (etkileşimli REPL), `chat "tek seferlik soru"`, `chat --agent <ad>`, `chat --json`, `echo "prompt" | kirocrew chat` (headless); REPL komutları `/compact`, `/model`, `/incognito`, `/clear`. Ayrıca `run TASK.md`, `gateway`, `setup`, `doctor`, `config`, `token`, `snapshot`/`restore` ve başka alt komutlar.
- **Özellikler:** Subagents, Scheduling (cron), **Task Runner**, Snapshot & restore, Artifacts (sürüm geçmişi ve kendi AWS hesabına deploy), Memory (dersler, tercihler), Knowledge, Agent backends (varsayılan Kiro CLI; Claude Code, Codex, OpenCode vb. deneysel), Multi-instance, Browser, Computer Use, Python betikli Workflows. Agent Capabilities panelinde Agents, MCP, Skills, Steering, Hooks ve Prompts yönetiliyor.
- **Task Runner:** `kirocrew run TASK.md` herhangi bir markdown spec'i adımlara böler; her adımı `taskrunner:{id}:task{N}` oturumunda çalıştırır; test geçerse commit eder; ayrı bir reviewer oturumu `git diff`'i doğrular; başarısızsa geri alıp 3 kez dener, en fazla 2 kez yeniden planlar; `kirocrew/task/{id}` dalında (repo varsa worktree'de) çalışır. Varsayılan sınırlar: `MAX_TOTAL_TASKS` 50, paralel 3. `.kiro/specs/.../tasks.md`'yi doğrudan okuyup okumadığını sayfa söylemiyor.
- **Bots:** Uzun soluklu bir hedefin sahibi olan, kendi hafızası ve çalışma alanı olan kalıcı ajan (örnek: haftada bir OSS PR'ı, flaky test azaltma).
- **Conductor mode (blog, 20 Kas 2026):** Composer'daki anahtar ile açılıyor. Bir conductor ajanı hedefi görevlere böler, worker ajanlar atar ve tek panoda izler. Varsayılan conductor'ın dosya düzenleme aracı yok. Sonuç `accept_eval` doğrulamasından geçmeden sayılmıyor. Varsayılan en fazla 32 açık görev.
- **Proje `.kiro` ilişkisi:** Crew sayfaları (capabilities, configuration, agent backends) Crew'un bir projenin `.kiro` steering, agent ya da hook dosyalarını okuyup okumadığını **söylemiyor**. Varsayılan arka uç Kiro CLI olduğu için `--agent ghost-scribe` muhtemelen CLI ajan profiline gidiyor; bu doğrulanmadı.
- **Ghost Scribe'da: kısmen.** `scripts/kiro-drive.py`, `kirocrew chat`'i pty üzerinden etkileşimli sürüyor ve logları `.kiro/log-*.txt` olarak saklıyor (bu, jüriye güçlü bir iz). **Öneri:** (a) pty yerine belgelenmiş headless yol `echo "$PROMPT" | kirocrew chat --agent ghost-scribe --json` ya da `kirocrew chat "..."`; daha sade ve makine okunur. (b) Kalan görevler için `kirocrew run` Task Runner'ı denemek; ayrı reviewer'lı commit döngüsü yazıda iyi durur. (c) Büyük bir parçada conductor mode denemek. (d) Kullanılan ajanın gerçekten `.kiro/agents/ghost-scribe.json` olduğunu bir log satırıyla kanıtlamak. Not: "Best Kiro Crew App" bonusu ayrı bir Crew uygulaması deposu istiyor; Ghost Scribe bunu karşılamıyor.

### 2.14 Kiro IDE 1.x (chat, context providers, Focus Mode, remote)

- **Chat:** Varsayılan ajan ya da yerleşik iş akışları (Spec, Plan, Bug Fix, Quick Spec); oturum ortasında ajan değiştirilebiliyor; paralel oturumlar; Markdown dışa aktarma; dockable chat; IDE 1.0'da Inline Chat kaldırıldı (`Cmd+L`).
- **Context providers (`#`):** `#file`, `#folder`, `#current`, `#code`, `#repository`, `#codebase`, `#terminal`, `#problems`, `#git diff`, `#docs`, `#url`, `#steering`, `#spec`, `#mcp`.
- **Agent Focus Mode (deneysel):** Sohbet öncelikli düzen, paralel oturumlar, iş akışı seçici; opt-in gerekmiyor.
- **Remote development (IDE 1.5.11):** Remote SSH (Linux, glibc 2.28+), Dev Containers (`devcontainer.json`), IDE içinde Cloud Session.
- **Ghost Scribe'da: bilinmiyor/yok.** İş akışı Crew üzerinden yürüyor. **Öneri:** Devpost "Kiro IDE, CLI, Web, Crew?" diye soruyor. IDE'de hiç değilse hook taşıma, Correctness ve Analyze Requirements için kısa bir oturum açıp ekran görüntüsü almak, "çeşitli Kiro araçları" puanına yarar.

### 2.15 Kiro for VS Code

- **Ne:** VS Code eklentisi (her planda dahil): yan çubukta chat, spec oturumları, `.kiro/specs`'ten CodeLens ile görev çalıştırma; steering, skills, MCP, hooks, workflows ve memory'yi okur. Focus Mode ve kurumsal yönetilen ayarlar yok.
- **Ghost Scribe'da: yok.** İsteğe bağlı.

### 2.16 Kiro Web, cloud sessions, autonomous mode, automations

- **Cloud sessions:** Harness yönetilen bir bulut sandbox'ında koşar; yerel kopya yüklenmez; `.kiro/` repo klonuyla gelir; sonuç genelde PR olarak döner. Aynı anda en fazla 10 oturum; Pro ve üstü plan gerekir.
- **Autonomous mode (Web):** Ajan planlar, adımlar için sub-agent kullanır ve iş bitince PR/MR açar; model seçilemez.
- **Automations (Schedule):** Saatlik, günlük ya da CRON (en sık saatte bir), görev başına en fazla 5 zamanlama, prompt en fazla 10.000 karakter, UTC.
- **Ghost Scribe'da: yok.** **Öneri:** Repo public olunca Web'de bir cloud session ile "rules kaynak denetimi" çalıştırıp PR almak, Web'in de kullanıldığını gösterir. Planın Pro olup olmadığını kontrol et.

### 2.17 Mobile

- **Ne:** Telefondan oturum oluşturma, sürdürme, yönlendirme; spec görünümü `requirements/design/tasks`'ı gösteriyor. Workflow yok. (Bu sayfaların ayrıntıları okunmadı; bilgi spec, cloud sessions ve changelog sayfalarından.)
- **Ghost Scribe'da: yok.**

### 2.18 Memory

- **Ne:** Oturumlar arası taşınan kayıtlar (komutlar, gelenekler, düzeltmeler). Yerel, kullanıcı hesabına bağlı; IDE ve CLI paylaşıyor. Erişim düzeyleri: otomatik kullan ve oluştur / istenince / salt okur / kullanma (varsayılan). Sayfaya göre tutarlı uygulanması gereken kurallar steering'e aittir.
- **Ghost Scribe'da: bilinmiyor.** Kurallar steering'de olduğu için doğru yerde. Ek öneri yok.

### 2.19 Compaction

- **Ne:** Bağlam sınırına yaklaşınca (varsayılan %80) eski geçmişi özetleme; görev durumu, değişen dosyalar ve kararlar korunur. Elle tetikleme `/compact` yalnızca CLI'da (Crew REPL'inde de `/compact` var). Tek yönlü. `PreCompact`/`PostCompact` hook'ları var.
- **Ghost Scribe'da: dolaylı.** Uzun Crew oturumları için `PostCompact` hook'u, özeti bir dosyaya yazıp log'a katabilir.

### 2.20 Checkpoints ve rewind

- **Ne:** IDE'de her prompt'ta checkpoint (dosya + bağlam geri alma), "Fork conversation" (dosyalara dokunmadan dal) ve son turu Revert. CLI'da `/rewind`. Yalnızca yerleşik dosya araçlarıyla yapılan değişiklikler izleniyor.
- **Ghost Scribe'da: bilinmiyor.** Git commit'leri zaten bu işi görüyor.

### 2.21 `.kiroignore`

- **Ne:** Ajanın okumaması gereken dosyalar için gitignore sözdizimi; proje kökünde ya da alt dizinlerde, global `~/.kiro/settings/kiroignore`. CLI V3'te eşleşen dosyalar okumadan ve aramadan çıkarılıyor. Web'de henüz yok.
- **Ghost Scribe'da: yok.** **Öneri:** Kökte `.env.local`, `.env.*`, `!.env.example` içeren bir `.kiroignore`. Ajan prompt'undaki ".env.local'e dokunma" kuralını zorunlu kılar. Ucuz ve görünür bir kazanç.

### 2.22 Local command sandbox

- **Ne:** Ajanın shell komutlarını (ve isteğe bağlı yerel stdio MCP sunucularını) işletim sistemi sınırına alma. Varsayılan kapalı; `.kiro/settings/sandbox.json` içinde `enabled: true`. Ağ modları `DEFAULT_BLOCKED`, `COMMON_DEPENDENCIES`, `DEFAULT_ALLOWED`; host izinleri `sandbox_network` kurallarıyla. macOS'ta Seatbelt. Sayfa bunun bir izolasyon garantisi olmadığını söylüyor.
- **Ghost Scribe'da: yok.** **Öneri:** Proje sağlık verisi temalı olduğu için `COMMON_DEPENDENCIES` + yalnızca `streaming.assemblyai.com` ve FDA alanlarına izin veren bir sandbox, "güvenlik" anlatısını güçlendirir. Önce yerelde test et.

### 2.23 ACP, modeller, built-in tools, yapılandırma kapsamları

- **ACP:** IDE, CLI, Web ve Mobile aynı protokolü kullanıyor; JetBrains ve Zed de bağlanabiliyor; istemciler arasında tam özellik eşitliği yok.
- **Modeller:** Auto (1.0x taban), Claude Opus 5.5 (2.0x), Sonnet 5.5 (1.3x), Haiku 5.5 (0.06x), GPT-5.6, Grok 4.7 ve açık ağırlıklı modeller. Effort ayarı IDE, CLI ve Web'de var. Ajanda `model` alanı mevcut bir modelle eşleşmezse ilk prompt başarısız olabiliyor.
- **Built-in tools:** `read`, `write`, `glob`, `grep`, `shell`, `web_search`, `web_fetch`, `code`, `introspect`, `delegate`, `subagent`, `knowledge`, `thinking`, `todo`, `goal` vb.; eski takma adlar `fs_read`, `fs_write`, `execute_bash`, `use_subagent`.
- **Kapsamlar ve öncelik:** MCP: ajan > proje > global. Ajanlar: proje > global. Steering, skills ve hooks birleştirilir. Permissions: herhangi bir deny kazanır. `KIRO_HOME` global dizini taşır.
- **Ghost Scribe'da:** Araç adları eski; 2.6'daki öneri bunu da düzeltir.

### 2.24 Fiyatlandırma, öğrenci ve hackathon kredileri

- **Planlar:** Free (0 $, ayda 50 kredi), Pro (20 $, 1.000), Pro+ (40 $, 2.000), Pro Max (100 $, 5.000), Power (200 $, 10.000), Teams (koltuk başı 20 $, havuzda 500), Enterprise. Ek kredi 0,04 $/kredi.
- **Öğrenci:** Katılımcı üniversitelerde bir yıl boyunca ayda 1.000 ücretsiz kredi (SheerID doğrulaması; okul listede yoksa ilgi formu).
- **Kiroween:** Kurallar bir kerelik 4.000 kredi tanımlıyor. Talep son tarihi 1 Ara 2026 12:00 PT, kodları kullanma son tarihi 4 Ara 2026.
- **Ghost Scribe'da:** Krediler tükenmeden önce, kalan iş için 4.000 kredi talebinin yapıldığını kontrol et.

### 2.25 Enterprise, gizlilik ve güvenlik (kısa)

- **Enterprise:** IAM Identity Center, Okta ya da Entra ID; AWS hesabı ve bölgesine bağlı Kiro profili; credit pooling ve kullanım sınırları; AWS konsolunda Kiro konsolu. 25 Kas 2026'da SOC 2 Type II kapsamına girdi (changelog).
- **Veri koruma:** Free ve bireysel abonelerin içeriği vazgeçilmezse hizmet iyileştirmesinde (eğitim dahil) kullanılabilir. Vazgeçme yolu: Settings > User > Application > Telemetry and Content. Enterprise varsayılan olarak hariç. İçerik us-east-1'de saklanıyor; TLS 1.2+.
- **Güvenlik sayfası:** Sorumluluk paylaşımlı; Supervised bir sandbox değil; hassas projeleri izole ortamda tut.
- **Ghost Scribe'da:** Veriler sentetik olduğu için risk düşük. Yazıda "gerçek hasta verisi yok + `.kiroignore` + deny kuralları" üçlüsünü belirtmek güven verir.

---

## 3. Jüri kontrol listesi (yalnızca resmi sayfalardan)

Kaynak: kiroween.devpost.com (ana sayfa ve Official Rules); kiro.dev/community bu sayfaya yönlendiriyor.

**Zorunlu (eksikse eleme riski)**
- [ ] Proje 30 Eki – 4 Ara 2026 arasında yapıldı; son teslim **4 Ara 2026, 14:00 PST** (TR: 5 Ara 01:00). (Rules)
- [ ] Kiro ile yapıldı (IDE, CLI, Web ve/veya Kiro Crew); "yetersiz Kiro kullanımı" diskalifiye sebebi. (Rules, Project Requirements)
- [ ] Dört kategoriden biri seçildi: Resurrection, Frankenstein, Skeleton Crew (iki ayrı uygulama klasörü ister), Costume Contest. (Rules)
- [ ] **Public GitHub** reposu (GitLab/Bitbucket değil); bütün kaynak, varlık ve kurulum talimatı içinde. (Rules)
- [ ] Açık kaynak **lisans dosyası**, repo sayfasının About bölümünde görünür. (Rules) Ghost Scribe'da `LICENSE` var; GitHub'da algılandığını kontrol et.
- [ ] Kökte **`/.kiro` dizini**, "specs, hooks, and steering" kullanımını gösteriyor; `.kiro` ya da alt klasörleri `.gitignore`'da **değil**. (Rules) Ghost Scribe'ın `.gitignore`'u `.kiro`'yu dışlamıyor.
- [ ] Çalışan uygulama URL'si; giriş gerekiyorsa bilgiler yalnızca Devpost formunda. (Rules)
- [ ] YouTube'da public, **3 dakikadan kısa** demo videosu. (Rules)
- [ ] "Kiro nasıl kullanıldı" yazısı. (Ana sayfa, Requirements)
- [ ] Uygulama kurulabiliyor ve videodaki gibi tutarlı çalışıyor. (Rules, Functionality)

**Yazıda cevaplanması beklenen sorular (Devpost'un kendi listesi)**
- [ ] Hangi Kiro uygulamaları: IDE, CLI, Web, Crew?
- [ ] Custom agent: oluşturuldu mu, hangi uygulamada, etkisi ne?
- [ ] Agent hooks: hangi iş akışları otomatikleşti, süreci nasıl iyileştirdi?
- [ ] Spec-driven: spec nasıl yapılandırıldı, vibe coding'e göre fark ne?
- [ ] Steering: hangi strateji en çok fark yarattı?
- [ ] MCP: hangi iş MCP olmadan zor ya da imkânsızdı?
- [ ] PBT: unit testin kaçırdığı neyi yakaladı, hangi gereksinimlerde açıldı?
- [ ] Kiro powers: hangi power'lar kullanıldı?

**Puanlama (Stage Two, eşit ağırlık, her biri %20 / 10 puan)** (Rules)
- [ ] **Potential Impact:** gerçek bir kitle için gerçek bir sorun mu, biri bunu kullanır mı?
- [ ] **Technological Implementation:** Kiro'yu ne kadar derin kullanmış, çeşitli Kiro araçları etkili mi, deney var mı? (Bölüm 0'daki eski biçim bulgusu burayı etkiler.)
- [ ] **Design:** proof of concept değil, bütünlüklü ve cilalı bir ürün deneyimi mi?
- [ ] **Innovation/Idea:** özgün mü, alışılmadık teknolojiler ya da kamu kaynakları (veri setleri) birleştirilmiş mi?
- [ ] **Presentation:** video uçtan uca çalışmayı gösteriyor mu; sorun, kitle ve önem net mi?
- [ ] Stage One: proje temaya uyuyor mu ve gerekli araçları makul ölçüde kullanıyor mu (geçti/kaldı).

**Bonuslar (isteğe bağlı)**
- [ ] Social Blitz: gönderi **#KiroweenHackathon26 ile başlamalı**, teslim döneminde yayımlanmalı, Kiro'yla ilgili bir görüş içermeli.
- [ ] Bonus Blog: üçüncü taraf blogda, "Kiroween 2026 hackathon kapsamında yazıldı" ibaresiyle; en iyi 100'e 2.000 kredi.
- [ ] Best Student Project (kategori başına 1.500 $ + 1 yıl Pro Max): bütün ekip öğrenci olmalı; LinkedIn, öğrenci e-postası, sınıf, bölüm ve okul bilgisi istenir.
- [ ] Best Kiro Crew App: ayrı bir Crew uygulaması GitHub deposu ister; Kiro ekibi ilk 50 içinden değerlendirir.

---

## 4. Okunmayanlar ("Not read")

Yüklenemeyenler:
- `https://kiro.dev/kiroween/`: HTTP 404 (böyle bir sayfa yok; hackathon bilgisi Devpost'tan alındı).
- `https://kiroween.devpost.com/` ve `/rules`: WebFetch ile 403 verdi; curl ile indirilip metni okundu (yani içerik okundu, araç değişti).

Docs menüsünde olup bu çalışmada açılmayanlar (zaman ve kapsam nedeniyle; içerikleri hakkında hiçbir şey iddia edilmedi):
- Get Started: `/docs/getting-started/installation/`, `/authentication/`, `/first-project/`
- Models: `/docs/models/available-models/`, `/effort/`, `/govcloud/`
- Features: `/docs/tools/` (V3 araç kataloğu), `/docs/specs/quick-spec/`, `/plan/`, `/analyze-requirements/`, `/best-practices/`, `/bugfix-specs/`; `/docs/hooks/examples/`, `/management/`, `/best-practices/`, `/troubleshooting/`; `/docs/mcp/usage/`, `/tool-search/`, `/examples/`, `/security/`, `/registry/`, `/share/`; `/docs/custom-agents/built-in/`, `/creating/`, `/examples/`, `/troubleshooting/`; `/docs/workflows/patterns/`, `/manage/`; `/docs/powers/installation/`
- IDE: `/docs/ide/setup/`, `/editor/interface/`, `/troubleshooting/`, `/experimental/focus-mode/`, `/whats-new-v1/permissions/`, `/agent-config/`, `/compaction/`, `/chat/slash-commands/` ve diğer chat alt sayfaları
- Extensions: `/docs/extensions/`
- CLI: `/docs/cli/setup/`, `/agent-harness/`, `/terminal-ui/`, `/chat/`, `/fullscreen/`, `/voice/`, `/acp/`, `/autocomplete/`, `/experimental/`, `/troubleshooting/`, `/2x-reference/`, `/v3/migration-guide/`, `/v3/upgrade-agent/`, `/v3/permissions/`, `/v3/hooks-migration/`, `/v3/acp-migration/`
- Crew: `/docs/crew/installation/`, `/lts/`, `/running-24-7/`, `/apps/`, `/system/`, `/security/`, `/troubleshooting/`, `/features/subagents/`, `/cron/`, `/snapshot/`, `/artifact-deploy/`, `/memory/`, `/knowledge/`, `/multi-instance/`, `/browser/`, `/computer-use/`, `/workflows/`; kanal sayfaları (`/interfaces/slack/` vb.)
- Web: `/docs/web/setup/`, `/identity-center/`, `/github/`, `/using-the-agent/`, `/cloud-configuration/`, `/sandbox/`
- Mobile: `/docs/mobile/`, `/setup/`, `/sessions/`, `/settings/`
- Reference: `/docs/reference/cli-commands/`, `/slash-commands/`, `/exit-codes/`, `/settings/`
- Billing: `/docs/billing/` ve 11 alt sayfası
- Enterprise: `/docs/enterprise/getting-started/` ve concepts dışındaki 17 alt sayfa
- Privacy and Security: `/code-references/`, `/compliance-validation/`, `/infrastructure-security/`, `/iam-permissions/`, `/firewalls/`, `/vpc-endpoints/`
- Guides ve Migration: `/docs/guides/` (3 alt sayfa), `/docs/upgrade-guides/` (3 sayfa)
- Site: `/enterprise/`, `/downloads/`, `/powers` kataloğu, `/showcase/`, `/events/`, `/ambassadors/`, blog yazıları (conductor-mode ve remote-workspaces dışındakiler)

---

## 5. Kaynaklar (okunan her URL)

kiro.dev belgeleri:
- https://kiro.dev/docs
- https://kiro.dev/docs/how-kiro-works/
- https://kiro.dev/docs/configuration/
- https://kiro.dev/docs/specs/
- https://kiro.dev/docs/specs/feature-specs/
- https://kiro.dev/docs/specs/correctness/
- https://kiro.dev/docs/steering/
- https://kiro.dev/docs/hooks/
- https://kiro.dev/docs/hooks/types/
- https://kiro.dev/docs/hooks/actions/
- https://kiro.dev/docs/mcp/
- https://kiro.dev/docs/mcp/configuration/
- https://kiro.dev/docs/custom-agents/
- https://kiro.dev/docs/custom-agents/configuration-reference/
- https://kiro.dev/docs/custom-agents/subagents/
- https://kiro.dev/docs/permissions/
- https://kiro.dev/docs/skills/
- https://kiro.dev/docs/powers/
- https://kiro.dev/docs/powers/create/
- https://kiro.dev/docs/workflows/
- https://kiro.dev/docs/workflows/authoring/
- https://kiro.dev/docs/cloud-sessions/
- https://kiro.dev/docs/memory/
- https://kiro.dev/docs/compaction/
- https://kiro.dev/docs/checkpoints/
- https://kiro.dev/docs/kiroignore/
- https://kiro.dev/docs/sandbox/
- https://kiro.dev/docs/acp/
- https://kiro.dev/docs/models/
- https://kiro.dev/docs/reference/built-in-tools/
- https://kiro.dev/docs/ide/whats-new-v1/
- https://kiro.dev/docs/ide/whats-new-v1/hooks/
- https://kiro.dev/docs/ide/0x-reference/
- https://kiro.dev/docs/ide/chat/
- https://kiro.dev/docs/ide/chat/autopilot/
- https://kiro.dev/docs/ide/experimental/
- https://kiro.dev/docs/ide/remote-development/
- https://kiro.dev/docs/extensions/vscode/
- https://kiro.dev/docs/cli/v3/
- https://kiro.dev/docs/cli/headless/
- https://kiro.dev/docs/crew/
- https://kiro.dev/docs/crew/bots/
- https://kiro.dev/docs/crew/chat/
- https://kiro.dev/docs/crew/capabilities/
- https://kiro.dev/docs/crew/features/
- https://kiro.dev/docs/crew/features/task-runner/
- https://kiro.dev/docs/crew/features/agent-backends/
- https://kiro.dev/docs/crew/interfaces/
- https://kiro.dev/docs/crew/interfaces/cli-reference/
- https://kiro.dev/docs/crew/configuration/
- https://kiro.dev/docs/web/autonomous-mode/
- https://kiro.dev/docs/web/automations/
- https://kiro.dev/docs/privacy-and-security/
- https://kiro.dev/docs/privacy-and-security/data-protection/
- https://kiro.dev/docs/enterprise/concepts/

kiro.dev site sayfaları:
- https://kiro.dev/
- https://kiro.dev/pricing/
- https://kiro.dev/students/
- https://kiro.dev/community/
- https://kiro.dev/changelog/
- https://kiro.dev/blog/
- https://kiro.dev/blog/conductor-mode/
- https://kiro.dev/blog/remote-workspaces/

Hackathon:
- https://kiroween.devpost.com/
- https://kiroween.devpost.com/rules
- https://kiro.dev/kiroween/ (404)
