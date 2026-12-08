pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/2.16.105/pdf.worker.min.js';

let votersList = [];
let rawPdfLines = [];

function toEnDigits(str) {
    if (!str) return '';
    const bn = '০১২৩৪৫৬৭৮৯';
    const en = '0123456789';
    return String(str).replace(/[০-৯]/g, d => en[bn.indexOf(d)]);
}

function toBnDigits(str) {
    if (!str) return '';
    const bn = '০১২৩৪৫৬৭৮৯';
    const en = '0123456789';
    return String(str).replace(/[0-9]/g, d => bn[en.indexOf(d)]);
}

function setBanner(msg, type = 'ok') {
    const banner = document.getElementById('statusBanner');
    const textEl = document.getElementById('statusText');
    banner.className = 'status-banner' + (type === 'warn' ? ' warn' : type === 'err' ? ' err' : '');
    textEl.textContent = msg;
}

function initDefaultYearOptions() {
    const select = document.getElementById('fYear');
    select.innerHTML = '<option value="">-- নির্বাচন করুন --</option>';
    for (let y = 2015; y >= 1940; y--) {
        const opt = document.createElement('option');
        opt.value = String(y);
        opt.textContent = toBnDigits(y) + ' (' + y + ')';
        select.appendChild(opt);
    }
}

// যেকোনো একটি বক্সে লিখলে বা সিলেক্ট করলে বাকি বক্সগুলো খালি করে একক সার্চ নিশ্চিত করে
function handleSingleInput(sourceField) {
    const map = {
        name: 'fName',
        father: 'fFather',
        mother: 'fMother',
        voter: 'fVoterNo'
    };
    const activeEl = document.getElementById(map[sourceField]);
    if (!activeEl || !activeEl.value.trim()) return;

    Object.keys(map).forEach(k => {
        if (k !== sourceField) {
            document.getElementById(map[k]).value = '';
        }
    });
    document.getElementById('fYear').value = '';
}

function handleYearSelect() {
    const yearVal = document.getElementById('fYear').value;
    if (yearVal) {
        document.getElementById('fName').value = '';
        document.getElementById('fFather').value = '';
        document.getElementById('fMother').value = '';
        document.getElementById('fVoterNo').value = '';
    }
    runSearch();
}

function onFileSelected() {
    const file = document.getElementById('pdfInput').files[0];
    if (!file) return;
    const sizeMB = (file.size / (1024 * 1024)).toFixed(2);
    setBanner(`ফাইল "${file.name}" (${sizeMB} MB) সিলেক্ট হয়েছে। এখন "ফাইল আপলোড করুন" বাটনে ক্লিক করুন।`, 'ok');
}

async function uploadAndParsePDF() {
    const file = document.getElementById('pdfInput').files[0];
    if (!file) {
        setBanner('অনুগ্রহ করে আগে একটি PDF ফাইল সিলেক্ট করুন।', 'warn');
        return;
    }

    const sizeMB = (file.size / (1024 * 1024)).toFixed(2);
    setBanner(`PDF ফাইল (${sizeMB} MB) পড়া হচ্ছে, অনুগ্রহ করে অপেক্ষা করুন...`, 'warn');
    votersList = [];
    rawPdfLines = [];

    try {
        const buffer = await file.arrayBuffer();
        const pdf = await pdfjsLib.getDocument({ data: buffer }).promise;
        let combinedText = '';

        for (let p = 1; p <= pdf.numPages; p++) {
            if (p % 10 === 0 || p === pdf.numPages) {
                setBanner(`PDF পড়া হচ্ছে: ${p} / ${pdf.numPages} পৃষ্ঠা সম্পন্ন...`, 'warn');
            }
            const page = await pdf.getPage(p);
            const content = await page.getTextContent();
            let lastY = null;
            let lineText = '';
            for (const item of content.items) {
                if (lastY !== null && Math.abs(lastY - item.transform[5]) > 4) {
                    lineText += '\n';
                }
                lineText += item.str + ' ';
                lastY = item.transform[5];
            }
            combinedText += lineText + '\n';
        }

        rawPdfLines = combinedText
            .split(/\r?\n/)
            .map(l => l.replace(/[ \t]+/g, ' ').trim())
            .filter(Boolean);

        extractVoters(combinedText);
        syncYearOptions();

        // পেজ লোডে বা আপলোডে কোনো অটোমেটিক ডাটা দেখাবে না—শুধু সার্চ করলে দেখাবে
        document.getElementById('resultTbody').innerHTML =
            '<tr><td colspan="6" class="no-data">ফাইল লোড হয়েছে। এখন যেকোনো একটি বক্সে তথ্য লিখে বা জন্মসাল সিলেক্ট করে "সার্চ করুন" চাপুন।</td></tr>';
        document.getElementById('countLabel').textContent = 'মোট: ০ টি';

        if (votersList.length > 0) {
            setBanner(`PDF ফাইল সফলভাবে আপলোড হয়েছে! (${votersList.length} জন ভোটার প্রস্তুত — সার্চ করুন)`, 'ok');
        } else if (rawPdfLines.length > 0) {
            setBanner(`PDF থেকে ${rawPdfLines.length} লাইন টেক্সট পাওয়া গেছে। যেকোনো তথ্য দিয়ে সার্চ করুন।`, 'ok');
        } else {
            setBanner('PDF থেকে টেক্সট পাওয়া যায়নি। ফাইলটি স্ক্যান করা ছবি হতে পারে।', 'err');
        }
    } catch (e) {
        console.error(e);
        setBanner('PDF ফাইলটি প্রসেস করতে সমস্যা হয়েছে।', 'err');
    }
}

function extractVoters(rawText) {
    const normalized = rawText.replace(/\r/g, '\n').replace(/[ \t]+/g, ' ');
    const chunks = normalized.split(/(?=নাম\s*[:ঃ])/g);

    chunks.forEach(chunk => {
        if (!/নাম\s*[:ঃ]/.test(chunk)) return;

        const nameM = chunk.match(/নাম\s*[:ঃ]\s*([^\n:ঃ]+?)(?=(ভোটার\s*নং|পিতা|মাতা|পেশা|জন্ম|ঠিকানা|$))/);
        const voterM = chunk.match(/ভোটার\s*নং\s*[:ঃ]\s*([০-৯0-9]+)/);
        const fatherM = chunk.match(/পিতা\s*[:ঃ]\s*([^\n:ঃ]+?)(?=(মাতা|পেশা|জন্ম|ঠিকানা|ভোটার|$))/);
        const motherM = chunk.match(/মাতা\s*[:ঃ]\s*([^\n:ঃ]+?)(?=(পেশা|জন্ম|ঠিকানা|পিতা|ভোটার|$))/);
        const dobM = chunk.match(/জন্ম\s*তারিখ\s*[:ঃ]\s*([^\n]+)/);

        let birthYear = '';
        if (dobM) {
            const enDob = toEnDigits(dobM[1]);
            const yrMatch = enDob.match(/\b(19\d{2}|20\d{2})\b/);
            if (yrMatch) birthYear = yrMatch[1];
        }

        const name = nameM ? nameM[1].trim() : '';
        const father = fatherM ? fatherM[1].trim() : '';
        const mother = motherM ? motherM[1].trim() : '';
        const voterNo = voterM ? voterM[1].trim() : '';

        if (name || voterNo || father || mother || birthYear) {
            votersList.push({
                name,
                father,
                mother,
                year: birthYear,
                voterNo,
                raw: chunk
            });
        }
    });
}

function syncYearOptions() {
    const select = document.getElementById('fYear');
    const yearSet = new Set();

    votersList.forEach(v => {
        if (v.year) yearSet.add(v.year);
    });

    rawPdfLines.forEach(line => {
        const matches = toEnDigits(line).match(/\b(19[4-9]\d|20[0-2]\d)\b/g);
        if (matches) matches.forEach(m => yearSet.add(m));
    });

    for (let y = 2015; y >= 1940; y--) {
        yearSet.add(String(y));
    }

    const sortedYears = [...yearSet].sort((a, b) => Number(b) - Number(a));
    select.innerHTML = '<option value="">-- নির্বাচন করুন --</option>';
    sortedYears.forEach(y => {
        const opt = document.createElement('option');
        opt.value = y;
        opt.textContent = toBnDigits(y) + ' (' + y + ')';
        select.appendChild(opt);
    });
}

function runSearch() {
    if (votersList.length === 0 && rawPdfLines.length === 0) {
        setBanner('আগে ভোটার তালিকার PDF ফাইল আপলোড করুন!', 'warn');
        return;
    }

    const qName = document.getElementById('fName').value.trim().toLowerCase();
    const qFather = document.getElementById('fFather').value.trim().toLowerCase();
    const qMother = document.getElementById('fMother').value.trim().toLowerCase();
    const qYear = toEnDigits(document.getElementById('fYear').value.trim());
    const qVoter = toEnDigits(document.getElementById('fVoterNo').value.trim());

    if (!qName && !qFather && !qMother && !qYear && !qVoter) {
        setBanner('অনুগ্রহ করে যেকোনো একটি বক্সে তথ্য লিখুন বা জন্মসাল সিলেক্ট করুন।', 'warn');
        return;
    }

    let matches = [];

    if (votersList.length > 0) {
        matches = votersList.filter(v => {
            if (qName) return v.name.toLowerCase().includes(qName) || v.raw.toLowerCase().includes(qName);
            if (qFather) return v.father.toLowerCase().includes(qFather) || v.raw.toLowerCase().includes(qFather);
            if (qMother) return v.mother.toLowerCase().includes(qMother) || v.raw.toLowerCase().includes(qMother);
            if (qYear) return toEnDigits(v.year).includes(qYear) || toEnDigits(v.raw).includes(qYear);
            if (qVoter) return toEnDigits(v.voterNo).includes(qVoter) || toEnDigits(v.raw).includes(qVoter);
            return false;
        });
    }

    // স্ট্রাকচার্ড পার্সিংয়ে না মিললে বা PDF-এ ভিন্ন ফরম্যাট থাকলে লাইন-ভিত্তিক ফলব্যাক সার্চ
    if (matches.length === 0 && rawPdfLines.length > 0) {
        const queryAny = qName || qFather || qMother || qYear || qVoter;
        const queryEn = toEnDigits(queryAny).toLowerCase();
        matches = rawPdfLines
            .filter(line => toEnDigits(line).toLowerCase().includes(queryEn))
            .map(line => ({
                name: line,
                father: '-',
                mother: '-',
                year: qYear || '-',
                voterNo: qVoter || '-'
            }));
    }

    renderRows(matches);
    document.getElementById('countLabel').textContent = `মোট: ${matches.length} টি`;
    setBanner(matches.length > 0 ? `${matches.length} টি তথ্য পাওয়া গেছে।` : 'কোনো তথ্য পাওয়া যায়নি।', matches.length > 0 ? 'ok' : 'warn');
}

function renderRows(rows) {
    const tbody = document.getElementById('resultTbody');
    tbody.innerHTML = '';

    if (!rows || rows.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" class="no-data">কোনো তথ্য পাওয়া যায়নি।</td></tr>';
        return;
    }

    rows.forEach((item, idx) => {
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td>${idx + 1}</td>
            <td>${item.name || '-'}</td>
            <td>${item.father || '-'}</td>
            <td>${item.mother || '-'}</td>
            <td>${item.year || '-'}</td>
            <td>${item.voterNo || '-'}</td>
        `;
        tbody.appendChild(tr);
    });
}

function clearFilters() {
    document.getElementById('fName').value = '';
    document.getElementById('fFather').value = '';
    document.getElementById('fMother').value = '';
    document.getElementById('fYear').value = '';
    document.getElementById('fVoterNo').value = '';
    document.getElementById('resultTbody').innerHTML =
        '<tr><td colspan="6" class="no-data">যেকোনো একটি বক্সে তথ্য লিখে বা জন্মসাল সিলেক্ট করে "সার্চ করুন" চাপুন।</td></tr>';
    document.getElementById('countLabel').textContent = 'মোট: ০ টি';
}

initDefaultYearOptions();
