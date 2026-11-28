// AI Academic Advisor & Interactive Planner for BMU CSE

import { BMU_GRADE_SCALE, RELATIVE_PRESETS } from './curriculum.js';
import { solveEndSemMarks, calculateRequiredSGPA, calculateUpdatedCGPA } from './endsem-solver.js';

export class BMUAIAdvisor {
  constructor(geminiApiKey = null) {
    this.geminiApiKey = geminiApiKey;
    this.conversationHistory = [];
  }

  setApiKey(key) {
    this.geminiApiKey = key ? key.trim() : null;
  }

  // Generate deterministic deep academic analysis using the BMU curriculum and grading engine
  generateComprehensiveAnalysis(data) {
    const {
      currentCGPA,
      completedCredits,
      targetCGPA,
      semester,
      courses,
      cutoffs,
      presetId = "moderate"
    } = data;

    const totalSemCredits = courses.reduce((sum, c) => sum + (Number(c.credits) || 0), 0);
    const solverResult = solveEndSemMarks({
      currentCGPA,
      completedCredits,
      targetCGPA,
      courses,
      cutoffs,
      strategy: "credit_priority"
    });

    const reqSGPA = solverResult.requiredSGPA;
    const maxPossible = solverResult.maxAttainableCGPA;
    const isFeasible = reqSGPA <= 10.0;

    // Identify high impact courses (4-credit)
    const highCreditCourses = courses.filter(c => Number(c.credits) >= 4);
    const lowCreditCourses = courses.filter(c => Number(c.credits) <= 2);

    // Identify top vulnerability
    const highestRiskSubject = [...solverResult.subjectPlans].sort((a, b) => {
      const riskWeight = { CRITICAL: 4, HIGH: 3, MODERATE: 2, LOW: 1, SAFE: 0 };
      return (riskWeight[b.riskLevel] || 0) - (riskWeight[a.riskLevel] || 0) || (b.requiredEndSem - a.requiredEndSem);
    })[0];

    // Determine advice tone and action steps
    let assessmentSummary = "";
    if (reqSGPA > 10.0) {
      assessmentSummary = `**Goal math check:** Reaching a ${targetCGPA.toFixed(2)} CGPA in this semester alone is mathematically unreachable because it requires an SGPA of **${reqSGPA.toFixed(2)}** (maximum possible is 10.00). Even with straight A+ (10.0 SGPA) across all courses this term, your highest attainable CGPA is **${maxPossible.toFixed(2)}**. Plan a two-semester progression to cross ${targetCGPA.toFixed(2)}.`;
    } else if (reqSGPA >= 9.0) {
      assessmentSummary = `**High-ambition target:** You need an SGPA of **${reqSGPA.toFixed(2)}** this semester. This leaves minimal margin in 4-credit core subjects. Prioritize locking in 40+ out of 50 in your theory end-sem exams.`;
    } else if (reqSGPA >= 8.0) {
      assessmentSummary = `**Achievable target:** You need an SGPA of **${reqSGPA.toFixed(2)}**. Consistent B+ and A grades in your core subjects will bring your cumulative CGPA up to **${targetCGPA.toFixed(2)}**.`;
    } else {
      assessmentSummary = `**Comfortable target:** You need an SGPA of **${reqSGPA.toFixed(2)}**. Maintain steady internals and avoid unforced errors on high-weightage submissions.`;
    }

    const highCreditWeightPct = totalSemCredits > 0
      ? Math.round((highCreditCourses.reduce((s, c) => s + Number(c.credits || 0), 0) / totalSemCredits) * 100)
      : 0;
    const highCreditNames = highCreditCourses.length > 0
      ? highCreditCourses.map(c => `\`${c.name}\` (${c.credits} cr)`).join(', ')
      : 'your highest-credit courses';

    const recommendations = [
      `**Prioritize 4-credit courses:** ${highCreditNames} carry **${highCreditWeightPct}%** of your semester credit weight. Securing an A+ here has four times the impact of a 1-credit lab.`,
      `**Relative grading buffer:** Under BMU's statistical moderation (${RELATIVE_PRESETS[presetId]?.label || 'Moderate Exam'}), if the paper proves difficult for the batch, the class mean (μ) drops and lowers the raw cutoff for A and B+ grades.`,
      `**Focus on \`${highestRiskSubject ? highestRiskSubject.name : 'highest-risk subject'}\`:** With internals of ${highestRiskSubject ? highestRiskSubject.internal : 0}/${highestRiskSubject ? highestRiskSubject.maxInternal : 50}, you need at least **${highestRiskSubject ? highestRiskSubject.requiredEndSem : 35}/${highestRiskSubject ? highestRiskSubject.maxEndSem : 50}** in End-Sem to reach **${highestRiskSubject ? highestRiskSubject.targetGrade : 'B+'}**.`,
      `**Safety margin:** Aim for 3 to 4 marks above the calculated cutoff in each exam to protect against score clustering near grade boundaries.`
    ];

    return {
      solverResult,
      assessmentSummary,
      recommendations,
      highestRiskSubject
    };
  }

  // Answer free-form chat query
  async askAdvisor(userPrompt, contextData) {
    // If user provided a Gemini API Key, try live Gemini model
    if (this.geminiApiKey) {
      try {
        const geminiReply = await this.callGeminiAPI(userPrompt, contextData);
        if (geminiReply) return geminiReply;
      } catch (err) {
        console.warn("Gemini API call failed, falling back to local academic advisor:", err);
      }
    }

    // High intelligence local academic reasoning engine
    return this.generateLocalAIResponse(userPrompt, contextData);
  }

  generateLocalAIResponse(prompt, data) {
    const p = prompt.toLowerCase();
    const {
      currentCGPA = 7.5,
      completedCredits = 40,
      targetCGPA = 8.5,
      courses = [],
      cutoffs = [],
      presetId = "moderate"
    } = data || {};

    const totalSemCredits = courses.reduce((sum, c) => sum + (Number(c.credits) || 0), 0) || 20;
    const reqResult = calculateRequiredSGPA(currentCGPA, completedCredits, targetCGPA, totalSemCredits);
    const solverResult = solveEndSemMarks({
      currentCGPA,
      completedCredits,
      targetCGPA,
      courses,
      cutoffs,
      strategy: "credit_priority"
    });

    if (p.includes("relative") || p.includes("grading") || p.includes("bell") || p.includes("curve")) {
      return `### How BMU's Relative Grading System Works
1. **Statistical Normalization:** BMU applies a normal Gaussian distribution (μ, σ) for cohorts with 30 or more students.
2. **Class Mean (μ) Anchor:** The batch average anchors the **Grade B** (7 points) to **B+** boundary.
3. **Standard Cutoff Tiers:**
   - **A+ (10 pts):** Total marks ≥ μ + 1.5σ (roughly top 5–10% of the section)
   - **A (9 pts):** Total marks between μ + 1.0σ and μ + 1.5σ
   - **B+ (8 pts):** Total marks between μ + 0.5σ and μ + 1.0σ
   - **B (7 pts):** Centered around the class median (μ − 0.2σ to μ + 0.5σ)
   - **D (4 pts):** Minimum passing threshold (≥ 35 total marks or μ − 2.0σ)
4. **Why Difficulty Shifts Help:** If an exam is unusually hard (for example, mean drops to 48), scoring 68/100 can earn an **A** or **A+**, whereas on an absolute scale that same 68 would fall to a B.`;
    }

    if (p.includes("plan") || p.includes("end-sem") || p.includes("marks needed") || p.includes("target")) {
      const highCreditList = courses.filter(c => c.credits >= 4).map(c => c.name).slice(0, 3).join(', ') || 'your 4-credit core subjects';
      return `### Your End-Sem Target Breakdown
- **Current CGPA:** ${currentCGPA} (${completedCredits} Credits)
- **Target CGPA:** ${targetCGPA}
- **Required Semester SGPA:** **${reqResult.requiredSGPA.toFixed(2)}**
- **Feasibility:** ${reqResult.statusMessage}

#### Minimum End-Sem Targets
${solverResult.subjectPlans.map(s => `- **${s.name}** (${s.credits} cr): Need **${s.requiredEndSem}/${s.maxEndSem}** in End-Sem for **Grade ${s.targetGrade}** (${s.targetGP} pts)`).join('\n')}

**Preparation priority:** Allocate roughly 60% of your revision hours to your highest-credit courses (${highCreditList}).`;
    }

    if (p.includes("what if") || p.includes("if i get") || p.includes("risk") || p.includes("fail")) {
      return `### Credit Sensitivity & Risk Analysis
- **4-Credit Course Impact:** Dropping 1 grade point in a 4-credit subject (such as A to B+) lowers your semester SGPA by **${(4 / totalSemCredits).toFixed(2)}** points.
- **2-Credit Course Impact:** Dropping 1 grade point in a 2-credit subject reduces your SGPA by **${(2 / totalSemCredits).toFixed(2)}** points.
- **Backlog Threshold Guard:** At BMU, scoring below the minimum pass boundary (total < 35 or below μ − 2.0σ) assigns an **F** grade (0 points). Prioritize clearing minimum passing marks in weaker courses first.`;
    }

    if (p.includes("percentage") || p.includes("convert") || p.includes("formula")) {
      const pct = (targetCGPA * 10).toFixed(1);
      return `### BMU Official GPA & Percentage Formulas
- **SGPA:** \`Sum(Course Credits × Grade Points) ÷ Total Semester Credits\`
- **CGPA:** \`Sum(All Earned Credits × Grade Points) ÷ Total Cumulative Credits\`
- **Percentage Equivalence:** \`Percentage = CGPA × 10\`
  - Your target CGPA of **${targetCGPA}** equals **${pct}%** under BMU academic regulations.`;
    }

    // Default response
    return `### BMU Academic Advisor Guidance
To reach a target CGPA of **${targetCGPA}** from **${currentCGPA}** across **${completedCredits}** completed credits:
1. You need an SGPA of **${reqResult.requiredSGPA.toFixed(2)}** across this semester's **${totalSemCredits}** credits.
2. ${reqResult.statusMessage}
3. Open the **End-Sem Target Solver** tab to see exact marks required per course based on your current internals.
4. Try asking: *"What if the exam mean drops to 50?"*, *"Which subjects carry the highest credit risk?"*, or *"Explain BMU relative grading."*`;
  }

  // Call official Gemini API if key is supplied
  async callGeminiAPI(userPrompt, data) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${this.geminiApiKey}`;

    const systemInstruction = `You are the specialized AI Academic Advisor for BML Munjal University (BMU), specifically for B.Tech Computer Science & Engineering students.
BMU uses a 10-point relative grading scale: A+ (10), A (9), B+ (8), B (7), C+ (6), C (5), D (4, minimum pass), F (0).
Courses evaluate 50% Internal Assessment + 50% End-Term Exam (Total 100).
Grades follow a normal distribution bell curve with Mean (mu) and Standard Deviation (sigma).
Current student context:
Current CGPA: ${data.currentCGPA || 7.5}, Completed Credits: ${data.completedCredits || 40}, Target CGPA: ${data.targetCGPA || 8.5}.
Be concise, encouraging, mathematically accurate, and provide concrete mark targets and study priorities.`;

    const body = {
      contents: [
        {
          role: "user",
          parts: [{ text: `${systemInstruction}\n\nStudent Query: ${userPrompt}` }]
        }
      ]
    };

    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });

    if (!res.ok) {
      throw new Error(`Gemini API error: ${res.status} ${res.statusText}`);
    }

    const json = await res.json();
    return json.candidates?.[0]?.content?.parts?.[0]?.text;
  }
}

