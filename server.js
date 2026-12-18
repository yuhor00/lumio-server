
import express from "express";
import cors from "cors";

const app = express();

app.use(cors());
app.use(express.json({ limit: "15mb" }));

const PORT = process.env.PORT || 3000;
const MODEL = "@cf/cloudflare/clef-2";

const LABELS = {
    latin_A: "A",
    latin_B: "B",
    latin_C: "C",
    latin_D: "D",

    cyr_A: "А",
    cyr_B: "Б",
    cyr_V: "В",
    cyr_G: "Г",

    position_1: "A",
    position_2: "B",
    position_3: "C",
    position_4: "D",

    unknown: "?"
};

function unknownAnswer(res, reason) {
    console.log("Ответ не определён:", reason);

    // Возвращаем ?, чтобы кнопка не зависала на ...
    return res.status(200).json({
        answer: "?"
    });
}

app.get("/", (req, res) => {
    res.send("Lumio Clef-2 Answer Solver is running!");
});

app.post("/ask", async (req, res) => {
    console.log("\n========== LUMIO CLEF-2 ==========");

    try {
        const { image } = req.body || {};

        if (!image || typeof image !== "string") {
            return res.status(400).json({
                error: "Изображение не получено"
            });
        }

        if (
            !image.startsWith("data:image/") ||
            !image.includes("base64,")
        ) {
            return res.status(400).json({
                error: "Неверный формат изображения"
            });
        }

        const token = process.env.CLOUDFLARE_API_TOKEN;
        const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;

        if (!token || !accountId) {
            return res.status(500).json({
                error: "Cloudflare API не настроен"
            });
        }

        console.log("Изображение получено:", image.length);
        console.log("Модель:", MODEL);
        console.log("Анализирую варианты ответа...");

        const response = await fetch(
            `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${MODEL}`,
            {
                method: "POST",
                headers: {
                    "Authorization": `Bearer ${token}`,
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    model: "clef-2",

                    state: `
Ты анализируешь изображение с учебным заданием.

Внимательно прочитай вопрос и все видимые варианты ответа.
Самостоятельно реши задание и проверь каждый вариант.

Выбери единственный правильный вариант.

Если варианты имеют латинские обозначения:
A, B, C, D — выбери соответствующий латинский вариант.

Если варианты имеют кириллические обозначения:
А, Б, В, Г — выбери соответствующий кириллический вариант.

Если букв нет, используй порядок вариантов сверху вниз:
первый, второй, третий, четвёртый.

Не выбирай первый вариант автоматически.
Не угадывай.
Если вопрос или варианты нельзя прочитать, выбери unknown.

Изображение является главным источником информации.
Не описывай интерфейс и не пересказывай экран.
`,

                    images: [image],

                    questions: {
                        correct_option: {
                            type: "choice",

                            instructions: `
Какой вариант ответа на изображении действительно правильный?

Прочитай условие, проанализируй все варианты и выбери
тот, который полностью отвечает условию.

Не выбирай вариант только из-за его положения.
Не отдавай предпочтение букве A.
Если невозможно определить ответ, выбирай unknown.
`,

                            criteria: {
                                latin_A:
                                    "Правильный вариант с латинской буквой A.",

                                latin_B:
                                    "Правильный вариант с латинской буквой B.",

                                latin_C:
                                    "Правильный вариант с латинской буквой C.",

                                latin_D:
                                    "Правильный вариант с латинской буквой D.",

                                cyr_A:
                                    "Правильный вариант с кириллической буквой А.",

                                cyr_B:
                                    "Правильный вариант с кириллической буквой Б.",

                                cyr_V:
                                    "Правильный вариант с кириллической буквой В.",

                                cyr_G:
                                    "Правильный вариант с кириллической буквой Г.",

                                position_1:
                                    "Правильный первый вариант сверху, если буквенных обозначений нет.",

                                position_2:
                                    "Правильный второй вариант сверху, если буквенных обозначений нет.",

                                position_3:
                                    "Правильный третий вариант сверху, если буквенных обозначений нет.",

                                position_4:
                                    "Правильный четвёртый вариант сверху, если буквенных обозначений нет.",

                                unknown:
                                    "Невозможно прочитать задание или определить правильный вариант."
                            }
                        }
                    }
                })
            }
        );

        const responseText = await response.text();

        console.log("Статус Cloudflare:", response.status);

        let data;

        try {
            data = JSON.parse(responseText);
        } catch {
            console.error("Некорректный JSON:", responseText);

            return unknownAnswer(res, "Некорректный JSON");
        }

        if (!response.ok || !data.success) {
            console.error("Ошибка Cloudflare:", data.errors);

            return unknownAnswer(
                res,
                data.errors?.[0]?.message || "Ошибка модели"
            );
        }

        const result = data.result || {};

        console.log(
            "Полный результат:",
            JSON.stringify(result, null, 2)
        );

        const decision =
            result.answers?.correct_option || {};

        let choice = decision.choice;

        if (typeof choice === "object" && choice !== null) {
            choice =
                choice.value ||
                choice.label ||
                choice.key ||
                choice.id;
        }

        console.log("Выбор модели:", choice);
        console.log("Вероятности:", decision.probabilities);
        console.log("Уверенность:", decision.confidence);

        const answer = LABELS[choice] || "?";

        console.log("ИТОГОВАЯ БУКВА:", answer);
        console.log("========== SUCCESS ==========");

        return res.json({
            answer
        });

    } catch (error) {
        console.error("ОШИБКА LUMIO:", error);

        return unknownAnswer(res, error.message);
    }
});

app.listen(PORT, "0.0.0.0", () => {
    console.log(`Lumio Clef-2 server started on port ${PORT}`);
});


