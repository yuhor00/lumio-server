import express from "express";
import cors from "cors";

const app = express();
app.use(cors());
app.use(express.json({ limit: "15mb" }));

const PORT = process.env.PORT || 3000;
const MODEL = "@cf/cloudflare/clef-2";

const latin = ["A", "B", "C", "D"];
const cyr = ["А", "Б", "В", "Г"];

async function askAI(image, state, criteria) {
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
                state,
                images: [image],
                questions: {
                    result: {
                        type: "choice",
                        instructions:
                            "Выбери один наиболее подходящий критерий.",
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

    let choice = data.result?.answers?.result?.choice;

    if (typeof choice === "object" && choice !== null) {
        choice = choice.value ||
                 choice.label ||
                 choice.key ||
                 choice.id;
    }

    return choice || "unknown";
}

async function detectMode(image) {
    const choice = await askAI(
        image,
        `
Прочитай вопрос и инструкцию к заданию.

Не решай само задание на этом этапе.

Если явно указано несколько правильных
ответов, выбери multiple.

Если требуется один ответ, выбери single.

Если количество не указано,
по умолчанию выбери single.

Если изображение невозможно прочитать,
выбери unknown.
        `,
        {
            single: "Нужно выбрать только один вариант.",
            multiple: "Нужно выбрать несколько вариантов.",
            unknown: "Задание невозможно прочитать."
        }
    );

    console.log("Режим задания:", choice);

    if (choice === "multiple") return "multiple";
    if (choice === "single") return "single";

    return "unknown";
}

function buildCriteria(mode) {
    const criteria = {
        unknown: "Невозможно определить ответ."
    };

    for (let mask = 1; mask <= 15; mask++) {
        const indexes = [0, 1, 2, 3].filter(
            i => (mask & (1 << i)) !== 0
        );

        if (mode === "single" && indexes.length !== 1) {
            continue;
        }

        const en = indexes.map(i => latin[i]).join(", ");
        const ru = indexes.map(i => cyr[i]).join(", ");

        criteria[`latin_${mask}`] =
            `Правильные варианты: ${en}.`;

        criteria[`cyr_${mask}`] =
            `Правильные варианты: ${ru}.`;
    }

    return criteria;
}

function decode(choice, mode) {
    const match = /^(latin|cyr)_(\d+)$/.exec(
        choice || ""
    );

    if (!match) return "?";

    const mask = Number(match[2]);

    if (mask < 1 || mask > 15) return "?";

    const labels = match[1] === "cyr" ? cyr : latin;

    const selected = labels.filter(
        (_, i) => (mask & (1 << i)) !== 0
    );

    if (mode === "single" && selected.length !== 1) {
        return "?";
    }

    return selected.join(", ");
}

async function solve(image, mode, stage) {
    const choice = await askAI(
        image,
        `
Внимательно прочитай вопрос и все варианты.

${stage}

Режим задания: ${
    mode === "single"
        ? "ТОЛЬКО ОДИН правильный ответ."
        : "Возможно несколько правильных ответов."
}

Проверь каждый вариант по смыслу вопроса.

Не выбирай несколько вариантов наугад.
Не добавляй лишние буквы.

Если не можешь прочитать задание,
выбери unknown.
        `,
        buildCriteria(mode)
    );

    const answer = decode(choice, mode);

    console.log("Ответ:", answer);

    return answer;
}

// Приблизительное положение варианта.
// Высота изображения разделена на 12 полос.

async function locate(image, label) {
    const criteria = {
        unknown: "Вариант не найден или положение неясно."
    };

    for (let i = 0; i < 12; i++) {
        const from = Math.round(i * 100 / 12);
        const to = Math.round((i + 1) * 100 / 12);

        criteria[`row_${i}`] =
            `Центр строки варианта ${label} находится ` +
            `на высоте ${from}–${to}% изображения сверху.`;
    }

    const choice = await askAI(
        image,
        `
Найди на изображении вариант ответа с меткой ${label}.

Определи вертикальное положение ЦЕНТРА строки
этого варианта.

Считай высоту всего изображения от верхнего
края (0%) до нижнего (100%).

Не путай метку варианта с упоминанием буквы
в вопросе.

Если вариант не виден или положение неясно,
выбери unknown.
        `,
        criteria
    );

    const match = /^row_(\d+)$/.exec(choice || "");

    if (!match) return null;

    const row = Number(match[1]);

    if (row < 0 || row > 11) return null;

    const height = 1 / 12;

    return {
        x: 0.02,
        y: row * height,
        width: 0.96,
        height
    };
}

app.get("/", (req, res) => {
    res.send("Lumio server is running!");
});

app.post("/ask", async (req, res) => {
    try {
        const { image } = req.body || {};

        if (
            typeof image !== "string" ||
            !image.startsWith("data:image/") ||
            !image.includes("base64,")
        ) {
            return res.status(400).json({
                answer: "?",
                boxes: []
            });
        }

        const mode = await detectMode(image);

        if (mode === "unknown") {
            return res.json({
                answer: "?",
                boxes: []
            });
        }

        console.log("=== ПЕРВАЯ ПРОВЕРКА ===");

        const first = await solve(
            image,
            mode,
            "Самостоятельно реши задание."
        );

        console.log("=== ВТОРАЯ ПРОВЕРКА ===");

        const second = await solve(
            image,
            mode,
            "Реши заново и проверь варианты."
        );

        let answer = "?";

        if (first === second && first !== "?") {
            answer = first;
        } else {
            console.log("=== ТРЕТЬЯ ПРОВЕРКА ===");

            const third = await solve(
                image,
                mode,
                "Внимательно перепроверь вопрос и найди правильный ответ."
            );

            if (
                third !== "?" &&
                (third === first || third === second)
            ) {
                answer = third;
            }
        }

        console.log("Итог:", answer);

        const boxes = [];

        if (answer !== "?") {
            for (const label of answer.split(", ")) {
                try {
                    const box = await locate(image, label);

                    if (box) {
                        boxes.push(box);
                    }
                } catch (error) {
                    console.error(
                        "Ошибка подсветки:",
                        error.message
                    );
                }
            }
        }

        return res.json({
            answer,
            boxes
        });

    } catch (error) {
        console.error("Ошибка Lumio:", error.message);

        return res.json({
            answer: "?",
            boxes: []
        });
    }
});

app.listen(PORT, "0.0.0.0", () => {
    console.log(`Lumio started on port ${PORT}`);
});
