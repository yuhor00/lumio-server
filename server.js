
import express from "express";
import cors from "cors";

const app = express();

app.use(cors());
app.use(express.json({ limit: "15mb" }));

const MODEL = "@cf/moondream/moondream3.1-9B-A2B";

app.get("/", (req, res) => {
    res.send("Lumio server is running with Moondream AI!");
});

app.post("/ask", async (req, res) => {
    console.log("========== LUMIO REQUEST ==========");
    console.log("Получен запрос на анализ экрана");

    try {
        const { image, question } = req.body || {};

        if (!image) {
            console.log("Ошибка: изображение отсутствует");
            return res.status(400).json({
                error: "Изображение не получено"
            });
        }

        console.log("Размер изображения:", image.length);
        console.log("Вопрос:", question || "Стандартный вопрос");

        const token = process.env.CLOUDFLARE_API_TOKEN;
        const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;

        if (!token || !accountId) {
            console.error("Не настроены переменные Cloudflare");
            return res.status(500).json({
                error: "Cloudflare API не настроен"
            });
        }

        console.log("Отправляю запрос в Cloudflare...");
        console.log("Модель:", MODEL);
        console.log("Задача: caption");

        const response = await fetch(
            `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${MODEL}`,
            {
                method: "POST",
                headers: {
                    "Authorization": `Bearer ${token}`,
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    task: "caption",
                    image: image,
                    caption_length: "normal",
                    max_tokens: 512
                })
            }
        );

        const responseText = await response.text();

        console.log("Статус Cloudflare:", response.status);
        console.log("Ответ Cloudflare:", responseText);

        let data;

        try {
            data = JSON.parse(responseText);
        } catch {
            console.error("Cloudflare вернул некорректный JSON");

            return res.status(502).json({
                error: "Cloudflare вернул некорректный ответ"
            });
        }

        if (!response.ok || !data.success) {
            console.error("Ошибка Cloudflare:", data.errors);

            return res.status(502).json({
                error:
                    data.errors?.[0]?.message ||
                    "Ошибка Cloudflare AI"
            });
        }

        console.log(
            "ПОЛНЫЙ RESULT:",
            JSON.stringify(data.result, null, 2)
        );

        const answer =
            data.result?.caption ||
            data.result?.answer;

        if (!answer) {
            console.error("Модель не вернула описание");

            return res.status(502).json({
                error: "Модель не вернула ответ",
                details: data.result || {}
            });
        }

        console.log("Lumio получил ответ от ИИ");
        console.log("Ответ:", answer);
        console.log("========== SUCCESS ==========");

        return res.json({ answer });

    } catch (error) {
        console.error("КРИТИЧЕСКАЯ ОШИБКА LUMIO:", error);

        return res.status(500).json({
            error: "Ошибка сервера Lumio"
        });
    }
});

const PORT = process.env.PORT || 3000;

app.listen(PORT, "0.0.0.0", () => {
    console.log(`Lumio Moondream server started on port ${PORT}`);
});

