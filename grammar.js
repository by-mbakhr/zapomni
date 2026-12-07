// Языковой конструктор: уроки, правила-подсказки и разборы фраз.
// Всё, что внутри фигурных скобок, — обычный JSON. Схема описана в GRAMMAR_DATA.md.
window.GRAMMAR = {
  "version": 1,
  "roles": {
    "who":     { "label": "Кто",       "hint": "кто делает или о ком речь" },
    "aux":     { "label": "Помощник",  "hint": "do, does, don't, doesn't: нужен для вопроса и отрицания" },
    "verb":    { "label": "Действие",  "hint": "что делает" },
    "be":      { "label": "Быть",      "hint": "am, is, are: ставится, когда действия нет" },
    "details": { "label": "Детали",    "hint": "что, где, когда" }
  },
  "patterns": {
    "statement": { "title": "Утверждение",           "order": ["who", "verb", "details"] },
    "negative":  { "title": "Отрицание",             "order": ["who", "aux", "verb", "details"] },
    "question":  { "title": "Вопрос",                "order": ["aux", "who", "verb", "details"] },
    "be":        { "title": "Фраза без действия",    "order": ["who", "be", "details"] },
    "be_neg":    { "title": "Без действия, отрицание", "order": ["who", "be", "details"] },
    "be_q":      { "title": "Без действия, вопрос",  "order": ["be", "who", "details"] }
  },
  "rules": {
    "order":              { "title": "Порядок слов",          "text": "В английском порядок жёсткий: сначала Кто, потом Действие, потом Детали." },
    "s_he":               { "title": "-s у he / she / it",     "text": "После he, she, it (один человек или предмет) к действию добавляем -s: she wants, he works." },
    "no_s_i":             { "title": "Без -s",                 "text": "После I, you, we, they действие без -s: I want, we live." },
    "dont":               { "title": "don't или doesn't",      "text": "Для I, you, we, they в отрицании — don't." },
    "doesnt":             { "title": "don't или doesn't",      "text": "Для he, she, it в отрицании — doesn't." },
    "no_s_after_aux":     { "title": "После помощника без -s", "text": "После do, does, don't, doesn't действие всегда без -s: I don't know, do you like." },
    "no_s_after_does":    { "title": "-s уже у помощника",     "text": "Does и doesn't уже «забрали» -s себе, поэтому действие без -s: she doesn't want, does he drink." },
    "do_q":               { "title": "Do или Does",            "text": "Вопрос с I, you, we, they начинается с Do." },
    "does_q":             { "title": "Do или Does",            "text": "Вопрос с he, she, it начинается с Does." },
    "no_do_statement":    { "title": "Помощник не нужен",      "text": "В обычном утверждении do и does не ставим: I want, she works." },
    "be_with_verb":       { "title": "am / is / are лишние",   "text": "Если есть действие, am / is / are не нужны. «Я хочу» — I want, а не I am want." },
    "be_form":            { "title": "am, is или are",         "text": "I → am, he / she / it → is, you / we / they → are." },
    "be_no_do":           { "title": "Здесь нет действия",     "text": "«Устал», «дома», «готов» — это не действие. Нужен am / is / are, а не do." },
    "not_alone":          { "title": "not не ходит один",      "text": "Перед действием одно not не ставят. Нужен помощник: don't или doesn't." },
    "subject_form":       { "title": "Форма для «Кто»",        "text": "На месте «Кто» стоят I, he, she, we, they. Me, him, her, us, them значат «меня, его, её, нас, их»." }
  },
  "lessons": [
    {
      "id": "a1-01",
      "level": "A1",
      "title": "Кто + Действие + Детали",
      "subtitle": "Утверждение, отрицание, вопрос и am / is / are",
      "words": [
        ["I", "я"], ["you", "ты, вы"], ["he", "он"], ["she", "она"], ["it", "оно, это"], ["we", "мы"], ["they", "они"],
        ["want", "хотеть"], ["like", "нравиться, любить"], ["need", "нуждаться"], ["have", "иметь"], ["know", "знать"],
        ["live", "жить"], ["work", "работать"], ["go", "идти, ехать"], ["eat", "есть"], ["drink", "пить"], ["see", "видеть"],
        ["coffee", "кофе"], ["tea", "чай"], ["water", "вода"], ["home", "дом"], ["money", "деньги"], ["time", "время"],
        ["friend", "друг"], ["phone", "телефон"], ["here", "здесь"], ["at home", "дома"], ["at work", "на работе"],
        ["every day", "каждый день"], ["tired", "уставший"], ["ready", "готовый"], ["happy", "счастливый"], ["busy", "занятой"],
        ["am", "есть (с I)"], ["is", "есть (с he, she, it)"], ["are", "есть (с you, we, they)"],
        ["do / does", "помощник для вопроса"], ["don't / doesn't", "помощник для «не»"], ["not", "не"]
      ],
      "theory": [
        {
          "id": "t1",
          "title": "Главная формула",
          "text": "По-русски можно сказать «Кофе я хочу», и всё понятно. В английском порядок жёсткий: сначала Кто, потом Действие, потом всё остальное.",
          "scheme": [["who", "Кто"], ["verb", "Действие"], ["details", "Детали"]],
          "examples": [["I want coffee.", "Я хочу кофе."], ["We live here.", "Мы живём здесь."], ["They know you.", "Они знают тебя."]]
        },
        {
          "id": "t2",
          "title": "Он, она, оно: добавь -s",
          "text": "Если «Кто» — один человек или предмет (he, she, it, my mom, the car), к действию прилипает -s.",
          "scheme": [["who", "he / she / it"], ["verb", "действие + s"], ["details", "Детали"]],
          "examples": [["She wants water.", "Она хочет воду."], ["He works at home.", "Он работает дома."], ["It works.", "Это работает."]]
        },
        {
          "id": "t3",
          "title": "Отрицание: нужен помощник",
          "text": "Нельзя сказать I not know. Нужен помощник: don't для I, you, we, they и doesn't для he, she, it. После doesn't -s у действия пропадает: помощник уже забрал его себе.",
          "scheme": [["who", "Кто"], ["aux", "don't / doesn't"], ["verb", "Действие"], ["details", "Детали"]],
          "examples": [["I don't know.", "Я не знаю."], ["She doesn't want water.", "Она не хочет воду."]]
        },
        {
          "id": "t4",
          "title": "Вопрос: помощник выходит вперёд",
          "text": "По-русски вопрос задают интонацией. По-английски помощник встаёт в начало: Do для I, you, we, they и Does для he, she, it. Действие снова без -s.",
          "scheme": [["aux", "Do / Does"], ["who", "Кто"], ["verb", "Действие"], ["details", "Детали?"]],
          "examples": [["Do you like tea?", "Ты любишь чай?"], ["Does he drink coffee?", "Он пьёт кофе?"]]
        },
        {
          "id": "t5",
          "title": "Когда действия нет: am / is / are",
          "text": "«Я устал», «Она дома», «Мы готовы» — здесь нет действия. На его место встаёт am, is или are: I am, he / she / it is, you / we / they are. В вопросе это слово выходит вперёд, в отрицании к нему добавляется not.",
          "scheme": [["who", "Кто"], ["be", "am / is / are"], ["details", "Детали"]],
          "examples": [["I am tired.", "Я устал."], ["She is at home.", "Она дома."], ["Are they at home?", "Они дома?"], ["I am not ready.", "Я не готов."]]
        }
      ],
      "phrases": [
        {
          "id": "a1-01-p01", "pattern": "statement", "ru": "Я хочу кофе.", "en": "I want coffee.",
          "blocks": [
            { "role": "who", "text": "I", "why": "Я. С I действие идёт без -s." },
            { "role": "verb", "text": "want", "why": "Действие сразу после «Кто». Помощник не нужен: это обычное утверждение." },
            { "role": "details", "text": "coffee", "why": "Что хочу — в конце." }
          ],
          "traps": [{ "w": "wants", "rule": "no_s_i" }, { "w": "am", "rule": "be_with_verb" }, { "w": "do", "rule": "no_do_statement" }]
        },
        {
          "id": "a1-01-p02", "pattern": "statement", "ru": "Она хочет воду.", "en": "She wants water.",
          "blocks": [
            { "role": "who", "text": "She", "why": "Она — один человек, значит будет -s." },
            { "role": "verb", "text": "wants", "why": "После she добавляем -s: want → wants." },
            { "role": "details", "text": "water", "why": "Что хочет — в конце." }
          ],
          "traps": [{ "w": "want", "rule": "s_he" }, { "w": "does", "rule": "no_do_statement" }, { "w": "is", "rule": "be_with_verb" }]
        },
        {
          "id": "a1-01-p03", "pattern": "statement", "ru": "Мы живём здесь.", "en": "We live here.",
          "blocks": [
            { "role": "who", "text": "We", "why": "Мы. С we действие без -s." },
            { "role": "verb", "text": "live", "why": "Действие сразу после «Кто»." },
            { "role": "details", "text": "here", "why": "Где — в конце." }
          ],
          "traps": [{ "w": "lives", "rule": "no_s_i" }, { "w": "are", "rule": "be_with_verb" }, { "w": "us", "rule": "subject_form" }]
        },
        {
          "id": "a1-01-p04", "pattern": "statement", "ru": "Он работает дома.", "en": "He works at home.",
          "blocks": [
            { "role": "who", "text": "He", "why": "Он — один человек, значит будет -s." },
            { "role": "verb", "text": "works", "why": "После he добавляем -s: work → works." },
            { "role": "details", "text": "at home", "why": "Где — в конце. «Дома» по-английски — at home." }
          ],
          "traps": [{ "w": "work", "rule": "s_he" }, { "w": "is", "rule": "be_with_verb" }, { "w": "him", "rule": "subject_form" }]
        },
        {
          "id": "a1-01-p05", "pattern": "negative", "ru": "Я не знаю.", "en": "I don't know.",
          "blocks": [
            { "role": "who", "text": "I", "why": "Я." },
            { "role": "aux", "text": "don't", "why": "Отрицание: нужен помощник. Для I — don't (do not)." },
            { "role": "verb", "text": "know", "why": "После помощника действие без -s." }
          ],
          "traps": [{ "w": "doesn't", "rule": "dont" }, { "w": "not", "rule": "not_alone" }, { "w": "knows", "rule": "no_s_after_aux" }]
        },
        {
          "id": "a1-01-p06", "pattern": "negative", "ru": "Она не хочет воду.", "en": "She doesn't want water.",
          "blocks": [
            { "role": "who", "text": "She", "why": "Она — один человек: помощник будет doesn't." },
            { "role": "aux", "text": "doesn't", "why": "Отрицание для he / she / it — doesn't (does not)." },
            { "role": "verb", "text": "want", "why": "-s уже у doesn't, поэтому want без -s." },
            { "role": "details", "text": "water", "why": "Что — в конце." }
          ],
          "traps": [{ "w": "don't", "rule": "doesnt" }, { "w": "wants", "rule": "no_s_after_does" }, { "w": "is", "rule": "be_with_verb" }]
        },
        {
          "id": "a1-01-p07", "pattern": "question", "ru": "Ты любишь чай?", "en": "Do you like tea?",
          "blocks": [
            { "role": "aux", "text": "Do", "why": "Вопрос: помощник выходит вперёд. Для you — Do." },
            { "role": "who", "text": "you", "why": "Ты." },
            { "role": "verb", "text": "like", "why": "После помощника действие без -s." },
            { "role": "details", "text": "tea", "why": "Что — в конце." }
          ],
          "traps": [{ "w": "does", "rule": "do_q" }, { "w": "likes", "rule": "no_s_after_aux" }, { "w": "are", "rule": "be_with_verb" }]
        },
        {
          "id": "a1-01-p08", "pattern": "question", "ru": "Он пьёт кофе?", "en": "Does he drink coffee?",
          "blocks": [
            { "role": "aux", "text": "Does", "why": "Вопрос про he: помощник Does выходит вперёд." },
            { "role": "who", "text": "he", "why": "Он." },
            { "role": "verb", "text": "drink", "why": "-s уже у Does, поэтому drink без -s." },
            { "role": "details", "text": "coffee", "why": "Что — в конце." }
          ],
          "traps": [{ "w": "do", "rule": "does_q" }, { "w": "drinks", "rule": "no_s_after_does" }, { "w": "is", "rule": "be_with_verb" }]
        },
        {
          "id": "a1-01-p09", "pattern": "be", "ru": "Я устал.", "en": "I am tired.",
          "blocks": [
            { "role": "who", "text": "I", "why": "Я." },
            { "role": "be", "text": "am", "why": "«Устал» — состояние, а не действие. На место действия ставим am. С I всегда am." },
            { "role": "details", "text": "tired", "why": "Какой я — в конце." }
          ],
          "traps": [{ "w": "do", "rule": "be_no_do" }, { "w": "is", "rule": "be_form" }, { "w": "are", "rule": "be_form" }]
        },
        {
          "id": "a1-01-p10", "pattern": "be_q", "ru": "Они дома?", "en": "Are they at home?",
          "blocks": [
            { "role": "be", "text": "Are", "why": "Вопрос без действия: are выходит вперёд. Для they — are." },
            { "role": "who", "text": "they", "why": "Они." },
            { "role": "details", "text": "at home", "why": "Где — в конце." }
          ],
          "traps": [{ "w": "do", "rule": "be_no_do" }, { "w": "is", "rule": "be_form" }, { "w": "them", "rule": "subject_form" }]
        }
      ]
    }
  ]
};
