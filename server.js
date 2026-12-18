

import express from "express";
import cors from "cors";

const app = express();

app.use(cors());
app.use(express.json({ limit: "15mb" }));

const PORT = process.env.PORT || 3000;
const MODEL = "@cf/meta/llama-3.2-11b-vision-instruct";

app.get("/", (req, res) => {
    res.send("Lumio Answer Solver is running!");
});

app.post("/ask", async (req, res) => {
    console.log("\n========== LUMIO SOLVER ==========");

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
        console.log("Начинаю анализ задания...");

        const systemPrompt = `
Ты Lumio — помощник по решению заданий на изображении.

ВНИМАТЕЛЬНО ВЫПОЛНИ ЗАДАНИЕ:

1. Найди вопрос или условие задания.
2. Прочитай его полностью.
3. Найди все варианты ответа.
4. Реши задание самостоятельно.
5. Проверь каждый вариант.
6. Выбери только тот вариант, который действительно соответствует условию.

СОХРАНЯЙ ИСХОДНЫЕ БУКВЫ:

Латиница: A, B, C, D.
Кириллица: А, Б, В, Г.

Не путай латинскую B с кириллической Б.
Не заменяй один алфавит другим.
Возвращай именно обозначение правильного варианта с изображения.

ЕСЛИ ВАРИАНТЫ БЕЗ БУКВ:
Используй порядок сверху вниз:
первый — A, второй — B, третий — C, четвёртый — D.

ЕСЛИ НЕВОЗМОЖНО ПРОЧИТАТЬ ЗАДАНИЕ:
Не угадывай. Верни знак вопроса.

ФОРМАТ ОТВЕТА:
Верни строго одну строку:

ANSWER: A

Вместо A поставь найденную букву в исходном алфавите.
Если ответ неизвестен, верни:

ANSWER: ?

Не добавляй объяснений до или после этой строки.
`;

        const response = await fetch(
            `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${MODEL}`,
            {
                method: "POST",
                headers: {
                    "Authorization": `Bearer ${token}`,
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    messages: [
                        {
                            role: "system",
                            content: systemPrompt
                        },
                        {
                            role: "user",
                            content: "Реши задание на изображении. Проверь правильность выбранного варианта. Верни только строку ANSWER: и одну букву."
                        }
                    ],
                    image: image,
                    max_tokens: 128,
                    temperature: 0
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

            return res.status(502).json({
                error: "Некорректный ответ Cloudflare"
            });
        }

        if (!response.ok || !data.success) {
            console.error("Ошибка Cloudflare:", data.errors);

            return res.status(502).json({
                error:
                    data.errors?.[0]?.message ||
                    "Ошибка выполнения Llama"
            });
        }

        const result = data.result || {};

        const rawAnswer =
            result.response ||
            result.choices?.[0]?.message?.content ||
            result.answer ||
            result.text ||
            "";

        console.log("ПОЛНЫЙ ОТВЕТ МОДЕЛИ:", rawAnswer);

        // Ищем явно обозначенный ответ
        const markerMatch = rawAnswer.match(
            /(?:ANSWER|ОТВЕТ|ВАРИАНТ)\s*[:：=—-]\s*([A-DА-Г?])(?=$|[\s.,;:!?])/iu
        );

        // Если модель вернула только одну букву
        const singleMatch = rawAnswer.trim().match(
            /^([A-DА-Г?])$/iu
        );

        const match = markerMatch || singleMatch;

        // Если формат не удалось распознать,
        // возвращаем ?, чтобы кнопка не зависала.
        const finalAnswer = match
            ? match[1].toUpperCase()
            : "?";

        console.log("ИТОГОВЫЙ ОТВЕТ:", finalAnswer);

        if (finalAnswer === "?") {
            console.log("Не удалось уверенно извлечь букву");
        }

        console.log("========== SUCCESS ==========");

        return res.json({
            answer: finalAnswer
        });

    } catch (error) {
        console.error("ОШИБКА LUMIO:", error);

        return res.status(500).json({
            error: "Ошибка сервера Lumio"
        });
    }
});

app.listen(PORT, "0.0.0.0", () => {
    console.log(`Lumio Answer Solver started on port ${PORT}`);
});


