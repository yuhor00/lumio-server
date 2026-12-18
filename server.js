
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

        // Проверяем изображение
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

        // Проверяем настройки Cloudflare
        const token = process.env.CLOUDFLARE_API_TOKEN;
        const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;

        if (!token || !accountId) {
            return res.status(500).json({
                error: "Cloudflare API не настроен"
            });
        }

        console.log("Изображение получено:", image.length);
        console.log("Модель:", MODEL);
        console.log("Начинаю поиск задания...");

        // Инструкция для ИИ
        const systemPrompt = `
Ты Lumio — умный помощник по решению заданий на экране.

ТВОЯ ЗАДАЧА:

1. Найди на изображении вопрос или задание.
2. Внимательно прочитай условие.
3. Найди все варианты ответа.
4. Самостоятельно реши задание.
5. Проверь каждый вариант.
6. Выбери правильный ответ.

ПРАВИЛА БУКВ:

Очень важно сохранять исходный алфавит букв.

Примеры:
Латинская A должна остаться A.
Латинская B должна остаться B.
Латинская C должна остаться C.
Латинская D должна остаться D.

Кириллическая А должна остаться А.
Кириллическая Б должна остаться Б.
Кириллическая В должна остаться В.
Кириллическая Г должна остаться Г.

Не путай визуально похожие символы.
Не заменяй латинские буквы кириллическими.
Не заменяй кириллические буквы латинскими.

ОПРЕДЕЛЕНИЕ ОТВЕТА:

Если варианты имеют буквенные обозначения, верни точную букву
правильного варианта с изображения.

Если варианты пронумерованы или не имеют букв,
используй порядок сверху вниз:
первый — A, второй — B, третий — C, четвёртый — D.

Если задание невозможно прочитать или ответ нельзя надёжно определить,
верни знак вопроса: ?

ФОРМАТ ОТВЕТА:

Верни только один символ.
Никаких объяснений.
Никакого описания экрана.
Никаких слов перед или после буквы.

Допустимые ответы:
A, B, C, D,
А, Б, В, Г,
?

Не угадывай ответ.
`;

        // Запрос к Llama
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
                            content: "Найди задание на изображении, реши его и верни только точную букву правильного ответа."
                        }
                    ],
                    image: image,
                    max_tokens: 16,
                    temperature: 0
                })
            }
        );

        // Получаем ответ Cloudflare
        const responseText = await response.text();

        console.log("Статус Cloudflare:", response.status);

        let data;

        try {
            data = JSON.parse(responseText);
        } catch {
            console.error("Некорректный JSON:", responseText);

            return res.status(502).json({
                error: "Cloudflare вернул некорректный ответ"
            });
        }

        // Проверяем ошибки модели
        if (!response.ok || !data.success) {
            console.error("Ошибка Cloudflare:", data.errors);

            return res.status(502).json({
                error:
                    data.errors?.[0]?.message ||
                    "Ошибка выполнения Llama"
            });
        }

        const result = data.result || {};

        // Получаем текст ответа
        const rawAnswer =
            result.response ||
            result.choices?.[0]?.message?.content ||
            result.answer ||
            result.text;

        if (
            typeof rawAnswer !== "string" ||
            !rawAnswer.trim()
        ) {
            console.error("Модель вернула пустой ответ");

            return res.status(502).json({
                error: "Модель не вернула ответ"
            });
        }

        console.log("Ответ модели:", rawAnswer);

        // Убираем возможное оформление ответа
        let cleanedAnswer = rawAnswer.trim();

        cleanedAnswer = cleanedAnswer
            .replace(/^```(?:text)?/i, "")
            .replace(/```$/i, "")
            .trim();

        cleanedAnswer = cleanedAnswer.replace(
            /^(?:правильный\s+ответ|ответ|вариант)\s*[:：—-]\s*/iu,
            ""
        );

        cleanedAnswer = cleanedAnswer.replace(
            /^[*_`#\s]+|[*_`\s]+$/g,
            ""
        );

        // Извлекаем только одну букву
        const match = cleanedAnswer.match(
            /^([A-DА-Г?])(?=$|[\s).,:;])/iu
        );

        if (!match) {
            console.error("Не удалось определить букву:", cleanedAnswer);

            return res.status(502).json({
                error: "ИИ вернул ответ в неправильном формате"
            });
        }

        // Переводим в верхний регистр, сохраняя алфавит
        const finalAnswer = match[1].toUpperCase();

        console.log("ИТОГОВАЯ БУКВА:", finalAnswer);
        console.log("========== SUCCESS ==========");

        return res.json({
            answer: finalAnswer
        });

    } catch (error) {
        console.error("КРИТИЧЕСКАЯ ОШИБКА LUMIO:", error);

        return res.status(500).json({
            error: "Ошибка сервера Lumio"
        });
    }
});

app.listen(PORT, "0.0.0.0", () => {
    console.log(
        `Lumio Answer Solver started on port ${PORT}`
    );
});

