#pragma once

#include <algorithm>
#include <array>
#include <atomic>
#include <cmath>
#include <vector>

namespace morphius
{

struct SynthParams
{
    bool monoLegato = true;
    float portamento = 2.5f;   // 0 .. 10
    int mode = 0;              // 0 = N (Classic), 1 = S (Saturated Dual-Saw)
    int bendRange = 3;         // 1 .. 24 semitones
    float pitchWheel = 0.0f;   // -1 .. +1
    float modWheel = 0.0f;     // 0 .. 1
    float cutoff = 3200.0f;    // Hz
    float resonance = 0.28f;   // 0 .. 0.92
    float subDrive = 0.40f;    // 0 .. 1
    float release = 0.28f;     // seconds
    float outputGain = 0.78f;  // 0 .. 1
};

struct VisualTelemetry
{
    std::atomic<float> chestCharge { 0.0f };
    std::atomic<float> mouthOpen { 0.0f };
    std::atomic<float> notePulse { 0.0f };
    std::atomic<float> headTilt { 0.0f };
    std::atomic<float> anger { 0.0f };
    std::atomic<int> activeNotes { 0 };
};

class SynthEngine
{
public:
    static constexpr int kMaxVoices = 8;

    void prepare (double newSampleRate)
    {
        sampleRate = std::max (8000.0, newSampleRate);
        for (auto& v : voices)
            v.reset();
        heldNotes.clear();
        hasLastMonoFreq = false;
        chestChargeVal = 0.0f;
        mouthOpenVal = 0.0f;
        notePulseVal = 0.0f;
        headTiltVal = 0.0f;
        angerVal = 0.0f;
        lfoPhase = 0.0f;
    }

    void noteOn (int midiNote, float velocity, const SynthParams& params)
    {
        const float vel = std::clamp (velocity, 0.05f, 1.0f);
        lastVelocity = vel;
        lastPlayedNote = midiNote;

        // Gradual chest light charge bump + head nod pulse
        chestChargeVal = std::min (1.0f, chestChargeVal + 0.14f + 0.14f * vel);
        notePulseVal = 1.0f;

        auto it = std::find_if (heldNotes.begin(), heldNotes.end(),
                                [midiNote] (const HeldNote& h) { return h.note == midiNote; });
        if (it == heldNotes.end())
            heldNotes.push_back ({ midiNote, vel });
        else
            it->velocity = vel;

        const float targetHz = midiNoteToHz (static_cast<float> (midiNote));

        if (params.monoLegato)
        {
            auto& v = voices[0];
            const bool isLegato = v.active && v.gate;

            if (! isLegato)
            {
                v.active = true;
                v.gate = true;
                v.envStage = Voice::EnvStage::Attack;
                v.filterEnv = 1.0f;
                if (! hasLastMonoFreq || params.portamento <= 0.05f)
                    v.currentFreq = targetHz;
            }

            v.midiNote = midiNote;
            v.velocity = vel;
            v.targetFreq = targetHz;
            hasLastMonoFreq = true;

            for (int i = 1; i < kMaxVoices; ++i)
            {
                if (voices[i].active)
                    voices[i].gate = false;
            }
        }
        else
        {
            Voice* chosen = nullptr;
            for (auto& v : voices)
            {
                if (v.active && v.midiNote == midiNote)
                {
                    chosen = &v;
                    break;
                }
            }
            if (chosen == nullptr)
            {
                for (auto& v : voices)
                {
                    if (! v.active)
                    {
                        chosen = &v;
                        break;
                    }
                }
            }
            if (chosen == nullptr)
                chosen = &voices[0];

            chosen->active = true;
            chosen->gate = true;
            chosen->midiNote = midiNote;
            chosen->velocity = vel;
            chosen->targetFreq = targetHz;
            if (params.portamento <= 0.05f || chosen->currentFreq <= 1.0f)
                chosen->currentFreq = targetHz;
            chosen->envStage = Voice::EnvStage::Attack;
            chosen->filterEnv = 1.0f;
        }
    }

    void noteOff (int midiNote, const SynthParams& params)
    {
        heldNotes.erase (
            std::remove_if (heldNotes.begin(), heldNotes.end(),
                            [midiNote] (const HeldNote& h) { return h.note == midiNote; }),
            heldNotes.end());

        if (params.monoLegato)
        {
            auto& v = voices[0];
            if (! heldNotes.empty())
            {
                const auto& back = heldNotes.back();
                v.midiNote = back.note;
                v.velocity = back.velocity;
                v.targetFreq = midiNoteToHz (static_cast<float> (back.note));
                v.gate = true;
                lastPlayedNote = back.note;
            }
            else
            {
                v.gate = false;
                if (v.active && v.envStage != Voice::EnvStage::Release)
                    v.envStage = Voice::EnvStage::Release;
            }
        }
        else
        {
            for (auto& v : voices)
            {
                if (v.active && v.midiNote == midiNote && v.gate)
                {
                    v.gate = false;
                    v.envStage = Voice::EnvStage::Release;
                }
            }
        }
    }

    void allNotesOff()
    {
        heldNotes.clear();
        for (auto& v : voices)
        {
            v.gate = false;
            if (v.active)
                v.envStage = Voice::EnvStage::Release;
        }
    }

    void renderBlock (float* left, float* right, int numSamples, const SynthParams& params, VisualTelemetry& telemetry)
    {
        if (numSamples <= 0)
            return;

        const float sr = static_cast<float> (sampleRate);
        const float dtSample = 1.0f / sr;
        const float glideSec = std::max (0.002f, std::pow (std::clamp (params.portamento, 0.0f, 10.0f) / 10.0f, 1.45f) * 0.65f);
        const float glideCoeff = 1.0f - std::exp (-dtSample / glideSec);

        const float releaseSec = std::max (0.02f, params.release);
        const float releaseRate = dtSample / releaseSec;
        const float attackRate = dtSample / 0.006f;
        const float filterDecayCoeff = std::exp (-dtSample / 0.22f);

        const float bendFactor = std::pow (2.0f, (params.pitchWheel * static_cast<float> (params.bendRange)) / 12.0f);
        const float lfoInc = 5.6f * dtSample;

        float sumSq = 0.0f;

        for (int i = 0; i < numSamples; ++i)
        {
            lfoPhase += lfoInc;
            if (lfoPhase >= 1.0f)
                lfoPhase -= 1.0f;

            const float lfo = std::sin (lfoPhase * 6.28318530718f);
            const float vibratoMul = 1.0f + lfo * params.modWheel * 0.028f;

            float mix = 0.0f;

            for (auto& v : voices)
            {
                if (! v.active)
                    continue;

                // Envelope
                if (v.gate)
                {
                    if (v.envStage == Voice::EnvStage::Attack)
                    {
                        v.env += attackRate;
                        if (v.env >= 1.0f)
                        {
                            v.env = 1.0f;
                            v.envStage = Voice::EnvStage::Sustain;
                        }
                    }
                }
                else
                {
                    v.env -= releaseRate * std::max (0.25f, v.env + 0.1f);
                    if (v.env <= 0.0001f)
                    {
                        v.reset();
                        continue;
                    }
                }

                // Smooth portamento
                v.currentFreq += (v.targetFreq - v.currentFreq) * glideCoeff;
                const float freq = std::clamp (v.currentFreq * bendFactor * vibratoMul, 16.0f, sr * 0.42f);

                const float dt1 = freq * dtSample;
                const float dt2 = std::min (0.45f, dt1 * (params.mode == 1 ? 1.0055f : 1.0f));
                const float dtSub = dt1 * 0.5f;

                v.phase1 += dt1;
                if (v.phase1 >= 1.0f) v.phase1 -= 1.0f;
                v.phase2 += dt2;
                if (v.phase2 >= 1.0f) v.phase2 -= 1.0f;
                v.phaseSub += dtSub;
                if (v.phaseSub >= 1.0f) v.phaseSub -= 1.0f;

                // PolyBLEP Sawtooth 1
                float saw1 = (2.0f * v.phase1 - 1.0f) - polyBlep (v.phase1, dt1);

                // Detuned Sawtooth 2 (engaged in Mode S)
                float oscSum = saw1 * 0.62f;
                if (params.mode == 1)
                {
                    const float saw2 = (2.0f * v.phase2 - 1.0f) - polyBlep (v.phase2, dt2);
                    oscSum += saw2 * 0.48f;
                }

                // Sub oscillator (-1 octave square/sine hybrid)
                const float subSquare = (v.phaseSub < 0.5f ? 1.0f : -1.0f)
                                        + polyBlep (v.phaseSub, dtSub)
                                        - polyBlep (std::fmod (v.phaseSub + 0.5f, 1.0f), dtSub);
                const float subSine = std::sin (v.phaseSub * 6.28318530718f);
                const float subMix = 0.55f * subSine + 0.45f * subSquare;
                oscSum += subMix * (0.18f + params.subDrive * 0.58f);

                // Analog drive stage
                const float driveAmt = 1.0f + params.subDrive * 3.4f + (params.mode == 1 ? 1.35f : 0.0f);
                float driven = std::tanh (oscSum * driveAmt);

                // 4-pole resonant ladder filter
                v.filterEnv *= filterDecayCoeff;
                const float envLift = 1.0f + v.filterEnv * (0.35f + 0.75f * v.velocity);
                const float modLift = params.modWheel * 2200.0f;
                const float fc = std::clamp (params.cutoff * envLift + modLift, 35.0f, sr * 0.44f);
                const float g = std::tan (3.14159265f * fc / sr);
                const float gNorm = g / (1.0f + g);
                const float k = std::clamp (params.resonance, 0.0f, 0.92f) * 3.85f;

                const float fbInput = driven - k * std::tanh (v.s[3]);
                for (int stage = 0; stage < 4; ++stage)
                {
                    const float inVal = (stage == 0) ? fbInput : v.s[stage - 1];
                    const float y = v.s[stage] + gNorm * (inVal - v.s[stage]);
                    v.s[stage] = y;
                }

                const float voiceOut = v.s[3] * v.env * (0.45f + 0.55f * v.velocity);
                mix += voiceOut;
            }

            const float outSample = std::tanh (mix * params.outputGain * 0.85f);
            left[i] = outSample;
            if (right != nullptr)
                right[i] = outSample;

            sumSq += outSample * outSample;
        }

        // Update lock-free visual telemetry once per block
        const float blockSec = static_cast<float> (numSamples) / sr;
        const int activeCount = static_cast<int> (heldNotes.size());

        if (activeCount > 0)
        {
            chestChargeVal = std::min (1.0f, chestChargeVal + (0.28f + 0.22f * lastVelocity) * blockSec);
        }
        else
        {
            chestChargeVal *= std::exp (-blockSec / 0.65f);
            if (chestChargeVal < 0.002f)
                chestChargeVal = 0.0f;
        }

        notePulseVal *= std::exp (-blockSec / 0.16f);
        if (notePulseVal < 0.002f)
            notePulseVal = 0.0f;

        const float rms = std::sqrt (sumSq / static_cast<float> (numSamples));
        const float targetMouth = std::min (1.0f, rms * 3.6f + (activeCount > 0 ? 0.18f : 0.0f) + notePulseVal * 0.35f);
        const float mouthRate = targetMouth > mouthOpenVal ? 24.0f : 10.0f;
        mouthOpenVal += (targetMouth - mouthOpenVal) * (1.0f - std::exp (-mouthRate * blockSec));
        if (mouthOpenVal < 0.002f)
            mouthOpenVal = 0.0f;

        const float noteOffset = activeCount > 0 ? static_cast<float> (lastPlayedNote - 60) / 24.0f : 0.0f;
        const float targetTilt = std::clamp (params.pitchWheel * 0.65f + noteOffset, -1.0f, 1.0f);
        headTiltVal += (targetTilt - headTiltVal) * (1.0f - std::exp (-12.0f * blockSec));

        const float pitchedNote = static_cast<float> (lastPlayedNote) + params.pitchWheel * static_cast<float> (params.bendRange);
        const float targetAnger = activeCount > 0 ? std::clamp ((pitchedNote - 50.0f) / 14.0f, 0.0f, 1.0f) : 0.0f;
        const float angerRate = targetAnger > angerVal ? 16.0f : 6.5f;
        angerVal += (targetAnger - angerVal) * (1.0f - std::exp (-angerRate * blockSec));
        if (angerVal < 0.002f)
            angerVal = 0.0f;

        telemetry.chestCharge.store (chestChargeVal, std::memory_order_relaxed);
        telemetry.mouthOpen.store (mouthOpenVal, std::memory_order_relaxed);
        telemetry.notePulse.store (notePulseVal, std::memory_order_relaxed);
        telemetry.headTilt.store (headTiltVal, std::memory_order_relaxed);
        telemetry.anger.store (angerVal, std::memory_order_relaxed);
        telemetry.activeNotes.store (activeCount, std::memory_order_relaxed);
    }

private:
    struct HeldNote
    {
        int note = 60;
        float velocity = 0.8f;
    };

    struct Voice
    {
        enum class EnvStage { Attack, Sustain, Release };

        bool active = false;
        bool gate = false;
        int midiNote = 60;
        float velocity = 0.8f;
        float currentFreq = 261.63f;
        float targetFreq = 261.63f;
        float phase1 = 0.0f;
        float phase2 = 0.0f;
        float phaseSub = 0.0f;
        float env = 0.0f;
        float filterEnv = 0.0f;
        EnvStage envStage = EnvStage::Attack;
        std::array<float, 4> s { 0.0f, 0.0f, 0.0f, 0.0f };

        void reset()
        {
            active = false;
            gate = false;
            env = 0.0f;
            filterEnv = 0.0f;
            envStage = EnvStage::Attack;
            s.fill (0.0f);
        }
    };

    static float midiNoteToHz (float note)
    {
        return 440.0f * std::pow (2.0f, (note - 69.0f) / 12.0f);
    }

    static float polyBlep (float t, float dt)
    {
        if (dt <= 0.0f)
            return 0.0f;
        if (t < dt)
        {
            t /= dt;
            return t + t - t * t - 1.0f;
        }
        if (t > 1.0f - dt)
        {
            t = (t - 1.0f) / dt;
            return t * t + t + t + 1.0f;
        }
        return 0.0f;
    }

    double sampleRate = 44100.0;
    std::array<Voice, kMaxVoices> voices;
    std::vector<HeldNote> heldNotes;
    bool hasLastMonoFreq = false;

    float lfoPhase = 0.0f;
    float lastVelocity = 0.8f;
    int lastPlayedNote = 60;

    float chestChargeVal = 0.0f;
    float mouthOpenVal = 0.0f;
    float notePulseVal = 0.0f;
    float headTiltVal = 0.0f;
    float angerVal = 0.0f;
};

} // namespace morphius

