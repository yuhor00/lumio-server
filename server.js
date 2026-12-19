
import express from "express";
import cors from "cors";

const app = express();
app.use(cors());
app.use(express.json({ limit: "15mb" }));

const PORT = process.env.PORT || 3000;
const MODEL = "@cf/cloudflare/clef-2";

// Все комбинации из четырёх вариантов.
const criteria = {
    unknown: "Невозможно определить правильные ответы."
};

const latin = ["A", "B", "C", "D"];
const cyr = ["А", "Б", "В", "Г"];

for (let mask = 1; mask < 16; mask++) {
    const indexes = [0, 1, 2, 3].filter(
        i => (mask & (1 << i)) !== 0
    );

    const en = indexes.map(i => latin[i]).join(", ");
    const ru = indexes.map(i => cyr[i]).join(", ");

    criteria[`latin_${mask}`] =
        `Правильные варианты: ${en}. ` +
        `Если букв нет, это позиции сверху вниз.`;

    criteria[`cyr_${mask}`] =
        `Правильные варианты с кириллическими буквами: ${ru}.`;
};

function decode(choice) {
    const match = /^(latin|cyr)_(\d+)$/.exec(choice || "");
    if (!match) return "?";

    const mask = Number(match[2]);
    if (mask < 1 || mask > 15) return "?";

    const labels = match[1] === "cyr" ? cyr : latin;

    return labels
        .filter((_, i) => (mask & (1 << i)) !== 0)
        .join(", ");
}

async function solve(image, stage) {
    const token = process.env.CLOUDFLARE_API_TOKEN;
    const account = process.env.CLOUDFLARE_ACCOUNT_ID;

    if (!token || !account) {
        throw new Error("Cloudflare не настроен");
    }

    const response = await fetch(
        `https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/${MODEL}`,
        {
            method: "POST",
            headers: {
                Authorization: `Bearer ${token}`,
                "Content-Type": "application/json"
            },
            signal: AbortSignal.timeout(30000),
            body: JSON.stringify({
                model: "clef-2",
                state: `
Прочитай вопрос и все варианты на изображении.

${stage}

В задании может быть один или несколько правильных ответов.
Не ограничивайся одним ответом автоматически.
Проверь каждый вариант отдельно.
Учитывай указание о количестве ответов.
Не добавляй неправильные варианты.
Если текст не читается, выбери unknown.
`,
                images: [image],
                questions: {
                    correct_option: {
                        type: "choice",
                        instructions:
                            "Выбери комбинацию, содержащую ВСЕ " +
                            "правильные варианты и только их.",
                        criteria
                    }
                }
            })
        }
    );

    const data = await response.json();

    if (!response.ok || !data.success) {
        throw new Error(`Cloudflare: ${response.status}`);
    }

    const decision = data.result?.answers?.correct_option || {};
    let choice = decision.choice;

    if (typeof choice === "object" && choice !== null) {
        choice = choice.value || choice.label ||
                 choice.key || choice.id;
    }

    const answer = decode(choice);
    console.log("Ответ:", answer, "Уверенность:", decision.confidence);

    return answer;
}

app.get("/", (req, res) => {
    res.send("Lumio server is running!");
});

app.post("/ask", async (req, res) => {
    try {
        const { image } = req.body || {};

        if (typeof image !== "string" ||
            !image.startsWith("data:image/") ||
            !image.includes("base64,")) {
            return res.status(400).json({ answer: "?" });
        }

        console.log("=== ПЕРВАЯ ПРОВЕРКА ===");

        const first = await solve(image,
            "Реши задание и выбери все правильные варианты.");

        console.log("=== ВТОРАЯ ПРОВЕРКА ===");

        const second = await solve(image,
            "Реши заново. Проверь каждый вариант отдельно.");

        if (first === second && first !== "?") {
            return res.json({ answer: first });
        }

        console.log("=== ТРЕТЬЯ ПРОВЕРКА ===");

        const third = await solve(image,
            "Перепроверь все варианты. Не пропускай " +
            "дополнительные правильные ответы.");

        let answer = "?";

        if (third !== "?" &&
            (third === first || third === second)) {
            answer = third;
        }

        console.log("Итог:", answer);
        return res.json({ answer });

    } catch (error) {
        console.error("Ошибка Lumio:", error.message);
        return res.json({ answer: "?" });
    }
});

app.listen(PORT, "0.0.0.0", () => {
    console.log(`Lumio started on port ${PORT}`);
});
