// NovelAI public image client, checked 2026-10-27. See docs/novelai-presets.md.
const V5_QUALITY = [
    { id: 'standard', name: 'standard', suffix: 'very aesthetic, masterpiece, no text' },
    { id: 'light', name: 'light', suffix: 'very aesthetic, amazing quality, no text' },
    { id: 'none', name: 'none' },
];

const V5_UC_HEAVY =
    'lowres, artistic error, film grain, scan artifacts, worst quality, bad quality, jpeg artifacts, ' +
    'very displeasing, chromatic aberration, dithering, halftone, screentone, multiple views, logo, ' +
    'too many watermarks, negative space, blank page';
const V5_UC_LIGHT =
    'lowres, bad hands, bad anatomy, artistic error, sepia, white haze, worst quality, very displeasing, ' +
    'jpeg artifacts, 0::ai-generated::';
const FURRY_FOCUS_UC =
    '{worst quality}, distracting watermark, unfinished, bad quality, {widescreen}, upscale, {sequence}, ' +
    '{{grandfathered content}}, blurred foreground, chromatic aberration, sketch, everyone, [sketch background], ' +
    'simple, [flat colors], ych (character), outline, multiple scenes, [[horror (theme)]], comic';
const HUMAN_FOCUS_UC =
    'lowres, artistic error, film grain, scan artifacts, worst quality, bad quality, jpeg artifacts, ' +
    'very displeasing, chromatic aberration, dithering, halftone, screentone, multiple views, logo, ' +
    'too many watermarks, negative space, blank page, @_@, mismatched pupils, glowing eyes, bad anatomy';

const V5_UC = [
    { id: 'heavy', name: 'heavy', category: 'heavy', prefix: V5_UC_HEAVY },
    { id: 'light', name: 'light', category: 'light', prefix: V5_UC_LIGHT },
    { id: 'furryFocus', name: 'furryFocus', category: 'furry', prefix: FURRY_FOCUS_UC },
    { id: 'humanFocus', name: 'humanFocus', category: 'human', prefix: HUMAN_FOCUS_UC },
    { id: 'none', name: 'none', category: 'none' },
];

const clone = list => list.map(item => ({ ...item }));

const presets = {
    'nai-diffusion-5-full': { quality: clone(V5_QUALITY), uc: clone(V5_UC) },
    'nai-diffusion-5-curated': { quality: clone(V5_QUALITY), uc: clone(V5_UC) },
    'nai-diffusion-4-5-full': {
        quality: [
            { id: 'standard', name: 'standard', suffix: 'very aesthetic, masterpiece, no text' },
            { id: 'none', name: 'none' },
        ],
        uc: [
            { id: 'heavy', name: 'heavy', category: 'heavy', prefix: V5_UC_HEAVY },
            {
                id: 'light',
                name: 'light',
                category: 'light',
                prefix: 'lowres, artistic error, scan artifacts, worst quality, bad quality, jpeg artifacts, multiple views, very displeasing, too many watermarks, negative space, blank page',
            },
            { id: 'furryFocus', name: 'furryFocus', category: 'furry', prefix: FURRY_FOCUS_UC },
            { id: 'humanFocus', name: 'humanFocus', category: 'human', prefix: HUMAN_FOCUS_UC },
            { id: 'none', name: 'none', category: 'none' },
        ],
    },
    'nai-diffusion-4-5-curated': {
        quality: [
            { id: 'standard', name: 'standard', suffix: 'very aesthetic, masterpiece, no text, -0.8::feet::, rating:general' },
            { id: 'none', name: 'none' },
        ],
        uc: [
            {
                id: 'heavy',
                name: 'heavy',
                category: 'heavy',
                prefix: 'blurry, lowres, upscaled, artistic error, film grain, scan artifacts, worst quality, bad quality, jpeg artifacts, very displeasing, chromatic aberration, halftone, multiple views, logo, too many watermarks, negative space, blank page',
            },
            {
                id: 'light',
                name: 'light',
                category: 'light',
                prefix: 'blurry, lowres, upscaled, artistic error, scan artifacts, jpeg artifacts, logo, too many watermarks, negative space, blank page',
            },
            {
                id: 'humanFocus',
                name: 'humanFocus',
                category: 'human',
                prefix: 'blurry, lowres, upscaled, artistic error, film grain, scan artifacts, bad anatomy, bad hands, worst quality, bad quality, jpeg artifacts, very displeasing, chromatic aberration, halftone, multiple views, logo, too many watermarks, @_@, mismatched pupils, glowing eyes, negative space, blank page',
            },
            { id: 'none', name: 'none', category: 'none' },
        ],
    },
    'nai-diffusion-4-full': {
        quality: [
            { id: 'standard', name: 'standard', suffix: 'no text, best quality, very aesthetic, absurdres' },
            { id: 'none', name: 'none' },
        ],
        uc: [
            {
                id: 'heavy',
                name: 'heavy',
                category: 'heavy',
                prefix: 'blurry, lowres, error, film grain, scan artifacts, worst quality, bad quality, jpeg artifacts, very displeasing, chromatic aberration, multiple views, logo, too many watermarks, white blank page, blank page',
            },
            {
                id: 'light',
                name: 'light',
                category: 'light',
                prefix: 'blurry, lowres, error, worst quality, bad quality, jpeg artifacts, very displeasing, white blank page, blank page',
            },
            { id: 'none', name: 'none', category: 'none' },
        ],
    },
    'nai-diffusion-4-curated-preview': {
        quality: [
            { id: 'standard', name: 'standard', suffix: 'rating:general, best quality, very aesthetic, absurdres' },
            { id: 'none', name: 'none' },
        ],
        uc: [
            {
                id: 'heavy',
                name: 'heavy',
                category: 'heavy',
                prefix: 'blurry, lowres, error, film grain, scan artifacts, worst quality, bad quality, jpeg artifacts, very displeasing, chromatic aberration, logo, dated, signature, multiple views, gigantic breasts, white blank page, blank page',
            },
            {
                id: 'light',
                name: 'light',
                category: 'light',
                prefix: 'blurry, lowres, error, worst quality, bad quality, jpeg artifacts, very displeasing, logo, dated, signature, white blank page, blank page',
            },
            { id: 'none', name: 'none', category: 'none' },
        ],
    },
    'nai-diffusion-3': {
        quality: [
            { id: 'standard', name: 'standard', suffix: 'best quality, amazing quality, very aesthetic, absurdres' },
            { id: 'none', name: 'none' },
        ],
        uc: [
            {
                id: 'heavy',
                name: 'heavy',
                category: 'heavy',
                prefix: 'lowres, {bad}, error, fewer, extra, missing, worst quality, jpeg artifacts, bad quality, watermark, unfinished, displeasing, chromatic aberration, signature, extra digits, artistic error, username, scan, [abstract]',
            },
            {
                id: 'light',
                name: 'light',
                category: 'light',
                prefix: 'lowres, jpeg artifacts, worst quality, watermark, blurry, very displeasing',
            },
            {
                id: 'humanFocus',
                name: 'humanFocus',
                category: 'human',
                prefix: 'lowres, {bad}, error, fewer, extra, missing, worst quality, jpeg artifacts, bad quality, watermark, unfinished, displeasing, chromatic aberration, signature, extra digits, artistic error, username, scan, [abstract], bad anatomy, bad hands, @_@, mismatched pupils, heart-shaped pupils, glowing eyes',
            },
            { id: 'none', name: 'none', category: 'none' },
        ],
    },
    'nai-diffusion-furry-3': {
        quality: [
            { id: 'standard', name: 'standard', suffix: '{best quality}, {amazing quality}' },
            { id: 'none', name: 'none' },
        ],
        uc: [
            {
                id: 'heavy',
                name: 'heavy',
                category: 'heavy',
                prefix: '{{worst quality}}, [displeasing], {unusual pupils}, guide lines, {{unfinished}}, {bad}, url, artist name, {{tall image}}, mosaic, {sketch page}, comic panel, impact (font), [dated], {logo}, ych, {what}, {where is your god now}, {distorted text}, repeated text, {floating head}, {1994}, {widescreen}, absolutely everyone, sequence, {compression artifacts}, hard translated, {cropped}, {commissioner name}, unknown text, high contrast',
            },
            {
                id: 'light',
                name: 'light',
                category: 'light',
                prefix: '{worst quality}, guide lines, unfinished, bad, url, tall image, widescreen, compression artifacts, unknown text',
            },
            { id: 'none', name: 'none', category: 'none' },
        ],
    },
};

// Keep a delimiter after the final official tag, including an empty custom UC.
for (const model of Object.values(presets)) {
    for (const list of Object.values(model)) {
        for (const preset of list) {
            for (const key of ['prefix', 'suffix']) {
                if (preset[key]) {
                    preset[key] = `${preset[key].trimEnd().replace(/,+$/, '')}, `;
                }
            }
        }
    }
}

const none = { id: 'none', name: 'none' };

export function novelAIPresets(model, kind) {
    return presets[model]?.[kind] ?? [none];
}

export function resolvePresetId(model, kind, id) {
    return novelAIPresets(model, kind).some(p => p.id === id) ? id : 'none';
}

export function selectedPreset(model, kind, id) {
    return novelAIPresets(model, kind).find(p => p.id === id) ?? none;
}

export function textRenderingLanguage(model) {
    if (/^nai-diffusion-5(?:-|$)/.test(model)) return 'original';
    return /^nai-diffusion-4(?:-|$)/.test(model) ? 'english' : 'none';
}

export function splitImageText(prompt) {
    const marker = /(?:^|\r?\n)[ \t]*text:(?!:)/i.exec(prompt);
    if (!marker) return { tags: prompt, text: '' };
    const text = prompt.slice(marker.index + marker[0].length).trim();
    return text
        ? { tags: prompt.slice(0, marker.index).trimEnd(), text }
        : { tags: prompt.slice(0, marker.index).trimEnd(), text: '' };
}

const join = (left, right) => (left.trimEnd() ? `${left.trimEnd().replace(/,+$/, '')}, ${right}` : right);

// V4+ applies quality only to the base caption, before text:, and UC only
// to the first |-segment. Preserve quoted ||...|| prompt chunks verbatim.
function baseEnd(prompt) {
    let quoted = false;
    for (let i = 0; i < prompt.length; i++) {
        if (prompt[i] === '|') {
            if (prompt[i + 1] === '|') {
                quoted = !quoted;
                i++;
            } else if (!quoted) {
                return i;
            }
        }
    }
    return prompt.length;
}

function addQuality(prompt, preset, modern) {
    if (!preset.suffix) return prompt;
    if (!modern) {
        return prompt
            .split('|')
            .map(part => {
                const weight = part.match(/(:[\d.]+$)/)?.[0] ?? '';
                const stripped = weight ? part.slice(0, -weight.length) : part;
                const suffix = weight ? preset.suffix.slice(0, -2) : preset.suffix;
                return join(stripped, suffix) + weight;
            })
            .join('|');
    }
    const end = baseEnd(prompt);
    const base = prompt.slice(0, end);
    const text = /(?:^|\s|[,.:[\]{}、。])text:(?!:)/i.exec(base);
    let split = text?.index ?? base.length;
    if (text && ']}。'.includes(text[0][0])) {
        split += 1;
    }
    const tail = text ? base.slice(split).trimStart().replace(/^,\s*/, '') : '';
    return join(base.slice(0, split), preset.suffix) + tail + prompt.slice(end);
}

export function applyNovelAIPresets(profile, prompt, negative, { textRendering = false } = {}) {
    const modern = /^nai-diffusion-(?:4|5)/.test(profile.model);
    const quality = selectedPreset(profile.model, 'quality', profile.qualityPreset);
    const suffix = textRendering ? quality.suffix?.replace(/(^|, )no text, /, '$1') : quality.suffix;
    prompt = addQuality(prompt, { suffix }, modern);
    const uc = selectedPreset(profile.model, 'uc', profile.ucPreset);
    if (uc.id !== 'none' && uc.prefix) {
        negative = uc.prefix + negative;
        // Official solveUc also suppresses NSFW on non-curated models unless
        // the positive prompt explicitly contains it. There is no tag dedup.
        if (!profile.model.includes('curated') && !prompt.toLowerCase().includes('nsfw')) {
            negative = `nsfw, ${negative}`;
        }
    }
    return { prompt, negative };
}
