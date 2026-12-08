pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/2.16.105/pdf.worker.min.js';

let votersList = [];

function toEnDigits(str) {
    if (!str) return '';
    const bn = '০১২৩৪৫৬৭৮৯';
    const en = '0123456789';
    return String(str).replace(/[০-৯]/g, d => en[bn.indexOf(d)]);
}

function setBanner(msg, type = 'ok') {
    const banner = document.getElementById('statusBanner');
    const textEl = document.getElementById('statusText');
    banner.className = 'status-banner' + (type === 'warn' ? ' warn' : type === 'err' ? ' err' : '');
    textEl.textContent = msg;
}

function onFileSelected() {
    const file = document.getElementById('pdfInput').files[0];
    if (!file) return;
    const sizeMB = (file.size / (1024 * 1024)).toFixed(2);
    setBanner(`ফাইল "${file.name}" (${sizeMB} MB) নির্বাচিত হয়েছে। এখন "ফাইল আপলোড করুন" বাটনে ক্লিক করুন।`, 'ok');
}

async function uploadAndParsePDF() {
    const file = document.getElementById('pdfInput').files[0];
    if (!file) {
        setBanner('অনুগ্রহ করে আগে একটি PDF ফাইল নির্বাচন করুন।', 'warn');
        return;
    }

    const sizeMB = (file.size / (1024 * 1024)).toFixed(2);
    setBanner(`PDF ফাইল (${sizeMB} MB) পড়া হচ্ছে, অনুগ্রহ করে অপেক্ষা করুন...`, 'warn');
    votersList = [];

    try {
        const buffer = await file.arrayBuffer();
        const pdf = await pdfjsLib.getDocument({ data: buffer }).promise;
        let combinedText = '';

        for (let p = 1; p <= pdf.numPages; p++) {
            if (p % 10 === 0 || p === pdf.numPages) {
                setBanner(`PDF ফাইল পড়া হচ্ছে: ${p} / ${pdf.numPages} পৃষ্ঠা সম্পন্ন...`, 'warn');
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

        extractVoters(combinedText);
        populateYearDropdown();

        if (votersList.length > 0) {
            setBanner(`PDF ফাইল সফলভাবে আপলোড হয়েছে! (${votersList.length} জন ভোটার পাওয়া গেছে)`, 'ok');
            renderRows(votersList.slice(0, 50));
            document.getElementById('countLabel').textContent = `মোট: ${votersList.length} টি (প্রথম ৫০টি)`;
        } else {
            setBanner('PDF থেকে টেক্সট ডাটা পাওয়া যায়নি। ফাইলটি স্ক্যান করা ছবি হলে টেক্সট পড়া যাবে না।', 'err');
            renderRows([]);
        }
    } catch (e) {
        console.error(e);
        setBanner('PDF ফাইলটি প্রসেস করতে সমস্যা হয়েছে।', 'err');
    }
}

function extractVoters(rawText) {
    const normalized = rawText.replace(/\r/g, '\n').replace(/[ \t]+/g, ' ');
    const chunks = normalized.split(/(?=নাম\s*:)/g);

    chunks.forEach(chunk => {
        if (!chunk.includes('নাম:')) return;

        const nameM = chunk.match(/নাম\s*:\s*([^\n:]+?)(?=(ভোটার\s*নং|পিতা|মাতা|পেশা|জন্ম|ঠিকানা|$))/);
        const voterM = chunk.match(/ভোটার\s*নং\s*:\s*([০-৯0-9]+)/);
        const fatherM = chunk.match(/পিতা\s*:\s*([^\n:]+?)(?=(মাতা|পেশা|জন্ম|ঠিকানা|ভোটার|$))/);
        const motherM = chunk.match(/মাতা\s*:\s*([^\n:]+?)(?=(পেশা|জন্ম|ঠিকানা|পিতা|ভোটার|$))/);
        const dobM = chunk.match(/জন্ম\s*তারিখ\s*:\s*([^\n]+)/);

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

        if (name || voterNo) {
            votersList.push({
                name,
                father,
                mother,
                year: birthYear,
                voterNo
            });
        }
    });
}

function populateYearDropdown() {
    const select = document.getElementById('fYear');
    const currentVal = select.value;
    const years = [...new Set(votersList.map(v => v.year).filter(Boolean))].sort((a, b) => b.localeCompare(a));
    select.innerHTML = '<option value="">-- নির্বাচন করুন --</option>';
    years.forEach(y => {
        const opt = document.createElement('option');
        opt.value = y;
        opt.textContent = y;
        select.appendChild(opt);
    });
    if (years.includes(currentVal)) select.value = currentVal;
}

function runSearch() {
    if (votersList.length === 0) {
        setBanner('আগে ভোটার তালিকার PDF ফাইল আপলোড করুন!', 'warn');
        return;
    }

    const qName = document.getElementById('fName').value.trim().toLowerCase();
    const qFather = document.getElementById('fFather').value.trim().toLowerCase();
    const qMother = document.getElementById('fMother').value.trim().toLowerCase();
    const qYear = toEnDigits(document.getElementById('fYear').value.trim());
    const qVoter = toEnDigits(document.getElementById('fVoterNo').value.trim());

    const matches = votersList.filter(v => {
        const okName = !qName || v.name.toLowerCase().includes(qName);
        const okFather = !qFather || v.father.toLowerCase().includes(qFather);
        const okMother = !qMother || v.mother.toLowerCase().includes(qMother);
        const okYear = !qYear || toEnDigits(v.year).includes(qYear);
        const okVoter = !qVoter || toEnDigits(v.voterNo).includes(qVoter);
        return okName && okFather && okMother && okYear && okVoter;
    });

    renderRows(matches);
    document.getElementById('countLabel').textContent = `মোট: ${matches.length} টি`;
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
    if (votersList.length > 0) {
        renderRows(votersList.slice(0, 50));
        document.getElementById('countLabel').textContent = `মোট: ${votersList.length} টি`;
    }
}
