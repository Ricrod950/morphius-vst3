#include "PluginProcessor.h"
#include "PluginEditor.h"
#include <array>

namespace
{
struct PresetSpec
{
    const char* name;
    bool monoLegato;
    float portamento;
    int mode;
    int bendRange;
    float cutoff;
    float resonance;
    float subDrive;
    float release;
    float outputGain;
};

constexpr std::array<PresetSpec, 6> kPresets {{
    { "Titan Sub Bass", true,  2.2f, 0,  3,  820.0f, 0.34f, 0.65f, 0.22f, 0.84f },
    { "Morphius Lead",  true,  3.2f, 1,  3, 4600.0f, 0.32f, 0.42f, 0.34f, 0.78f },
    { "Cyber Acid",     true,  1.8f, 1,  2, 1950.0f, 0.74f, 0.58f, 0.19f, 0.78f },
    { "Dark Glide",     true,  6.4f, 0,  7, 1250.0f, 0.22f, 0.48f, 0.62f, 0.80f },
    { "Neon Brass",     false, 0.8f, 1,  2, 6800.0f, 0.18f, 0.35f, 0.42f, 0.76f },
    { "Deep 808",       true,  3.8f, 0, 12,  420.0f, 0.16f, 0.78f, 0.55f, 0.86f }
}};
} // namespace

MorphiusAudioProcessor::MorphiusAudioProcessor()
    : AudioProcessor (BusesProperties().withOutput ("Output", juce::AudioChannelSet::stereo(), true)),
      apvts (*this, nullptr, "MORPHIUS_STATE", createParameterLayout())
{
    pMonoLegato  = apvts.getRawParameterValue ("monoLegato");
    pPortamento  = apvts.getRawParameterValue ("portamento");
    pMode        = apvts.getRawParameterValue ("mode");
    pBendRange   = apvts.getRawParameterValue ("bendRange");
    pPitchWheel  = apvts.getRawParameterValue ("pitchWheel");
    pModWheel    = apvts.getRawParameterValue ("modWheel");
    pCutoff      = apvts.getRawParameterValue ("cutoff");
    pResonance   = apvts.getRawParameterValue ("resonance");
    pSubDrive    = apvts.getRawParameterValue ("subDrive");
    pRelease     = apvts.getRawParameterValue ("release");
    pOutputGain  = apvts.getRawParameterValue ("outputGain");
    pPresetIndex = apvts.getRawParameterValue ("presetIndex");
}

juce::AudioProcessorValueTreeState::ParameterLayout MorphiusAudioProcessor::createParameterLayout()
{
    std::vector<std::unique_ptr<juce::RangedAudioParameter>> params;

    params.push_back (std::make_unique<juce::AudioParameterBool> (
        juce::ParameterID { "monoLegato", 1 }, "Mono / Legato", true));

    params.push_back (std::make_unique<juce::AudioParameterFloat> (
        juce::ParameterID { "portamento", 1 }, "Portamento",
        juce::NormalisableRange<float> (0.0f, 10.0f, 0.01f), 2.5f));

    params.push_back (std::make_unique<juce::AudioParameterChoice> (
        juce::ParameterID { "mode", 1 }, "Mode", juce::StringArray { "N", "S" }, 0));

    params.push_back (std::make_unique<juce::AudioParameterInt> (
        juce::ParameterID { "bendRange", 1 }, "Bend Range", 1, 24, 3));

    params.push_back (std::make_unique<juce::AudioParameterFloat> (
        juce::ParameterID { "pitchWheel", 1 }, "Pitch Wheel",
        juce::NormalisableRange<float> (-1.0f, 1.0f, 0.001f), 0.0f));

    params.push_back (std::make_unique<juce::AudioParameterFloat> (
        juce::ParameterID { "modWheel", 1 }, "Mod Wheel",
        juce::NormalisableRange<float> (0.0f, 1.0f, 0.001f), 0.0f));

    params.push_back (std::make_unique<juce::AudioParameterFloat> (
        juce::ParameterID { "cutoff", 1 }, "Cutoff",
        juce::NormalisableRange<float> (60.0f, 18000.0f, 1.0f, 0.28f), 3200.0f));

    params.push_back (std::make_unique<juce::AudioParameterFloat> (
        juce::ParameterID { "resonance", 1 }, "Resonance",
        juce::NormalisableRange<float> (0.0f, 0.92f, 0.001f), 0.28f));

    params.push_back (std::make_unique<juce::AudioParameterFloat> (
        juce::ParameterID { "subDrive", 1 }, "Sub / Drive",
        juce::NormalisableRange<float> (0.0f, 1.0f, 0.001f), 0.40f));

    params.push_back (std::make_unique<juce::AudioParameterFloat> (
        juce::ParameterID { "release", 1 }, "Release",
        juce::NormalisableRange<float> (0.02f, 1.8f, 0.001f, 0.45f), 0.28f));

    params.push_back (std::make_unique<juce::AudioParameterFloat> (
        juce::ParameterID { "outputGain", 1 }, "Output Gain",
        juce::NormalisableRange<float> (0.0f, 1.0f, 0.001f), 0.78f));

    params.push_back (std::make_unique<juce::AudioParameterInt> (
        juce::ParameterID { "presetIndex", 1 }, "Preset", 0, 5, 0));

    return { params.begin(), params.end() };
}

void MorphiusAudioProcessor::prepareToPlay (double sampleRate, int /*samplesPerBlock*/)
{
    synth.prepare (sampleRate);
    uiMidiCollector.reset (sampleRate);
}

void MorphiusAudioProcessor::releaseResources()
{
    synth.allNotesOff();
}

bool MorphiusAudioProcessor::isBusesLayoutSupported (const BusesLayout& layouts) const
{
    const auto& outSet = layouts.getMainOutputChannelSet();
    return outSet == juce::AudioChannelSet::mono() || outSet == juce::AudioChannelSet::stereo();
}

morphius::SynthParams MorphiusAudioProcessor::readCurrentParams() const
{
    morphius::SynthParams p;
    p.monoLegato = pMonoLegato->load (std::memory_order_relaxed) >= 0.5f;
    p.portamento = pPortamento->load (std::memory_order_relaxed);
    p.mode       = static_cast<int> (std::lround (pMode->load (std::memory_order_relaxed)));
    p.bendRange  = static_cast<int> (std::lround (pBendRange->load (std::memory_order_relaxed)));

    const float uiPitch = pPitchWheel->load (std::memory_order_relaxed);
    p.pitchWheel = std::clamp (uiPitch + midiPitchWheelOffset, -1.0f, 1.0f);

    const float uiMod = pModWheel->load (std::memory_order_relaxed);
    p.modWheel = hasMidiModOverride ? midiModWheelVal : uiMod;

    p.cutoff     = pCutoff->load (std::memory_order_relaxed);
    p.resonance  = pResonance->load (std::memory_order_relaxed);
    p.subDrive   = pSubDrive->load (std::memory_order_relaxed);
    p.release    = pRelease->load (std::memory_order_relaxed);
    p.outputGain = pOutputGain->load (std::memory_order_relaxed);
    return p;
}

void MorphiusAudioProcessor::processBlock (juce::AudioBuffer<float>& buffer, juce::MidiBuffer& midiMessages)
{
    juce::ScopedNoDenormals noDenormals;

    const int numSamples = buffer.getNumSamples();
    buffer.clear();

    // Merge UI virtual keyboard notes with incoming DAW MIDI
    uiMidiCollector.removeNextBlockOfMessages (midiMessages, numSamples);

    auto params = readCurrentParams();

    for (const auto metadata : midiMessages)
    {
        const auto msg = metadata.getMessage();
        if (msg.isNoteOn())
        {
            synth.noteOn (msg.getNoteNumber(), msg.getFloatVelocity(), params);
        }
        else if (msg.isNoteOff())
        {
            synth.noteOff (msg.getNoteNumber(), params);
        }
        else if (msg.isAllNotesOff() || msg.isAllSoundOff())
        {
            synth.allNotesOff();
        }
        else if (msg.isPitchWheel())
        {
            midiPitchWheelOffset = (static_cast<float> (msg.getPitchWheelValue()) - 8192.0f) / 8192.0f;
            params.pitchWheel = std::clamp (pPitchWheel->load (std::memory_order_relaxed) + midiPitchWheelOffset, -1.0f, 1.0f);
        }
        else if (msg.isController() && msg.getControllerNumber() == 1)
        {
            hasMidiModOverride = true;
            midiModWheelVal = static_cast<float> (msg.getControllerValue()) / 127.0f;
            params.modWheel = midiModWheelVal;
        }
    }

    livePitchWheel.store (params.pitchWheel, std::memory_order_relaxed);
    liveModWheel.store (params.modWheel, std::memory_order_relaxed);

    float* left = buffer.getWritePointer (0);
    float* right = buffer.getNumChannels() > 1 ? buffer.getWritePointer (1) : nullptr;
    synth.renderBlock (left, right, numSamples, params, telemetry);
}

void MorphiusAudioProcessor::injectUiMidiNote (bool isNoteOn, int midiNote, float velocity)
{
    const auto clampedNote = std::clamp (midiNote, 0, 127);
    const auto velByte = static_cast<juce::uint8> (std::clamp (std::lround (velocity * 127.0f), 1L, 127L));
    auto msg = isNoteOn ? juce::MidiMessage::noteOn (1, clampedNote, velByte)
                        : juce::MidiMessage::noteOff (1, clampedNote);
    msg.setTimeStamp (juce::Time::getMillisecondCounterHiRes() * 0.001);
    uiMidiCollector.addMessageToQueue (msg);
}

void MorphiusAudioProcessor::applyPreset (int index)
{
    const int idx = std::clamp (index, 0, static_cast<int> (kPresets.size()) - 1);
    const auto& preset = kPresets[static_cast<size_t> (idx)];

    auto setParamValue = [this] (const char* paramId, float plainVal)
    {
        if (auto* param = apvts.getParameter (paramId))
        {
            param->beginChangeGesture();
            param->setValueNotifyingHost (param->convertTo0to1 (plainVal));
            param->endChangeGesture();
        }
    };

    setParamValue ("presetIndex", static_cast<float> (idx));
    setParamValue ("monoLegato", preset.monoLegato ? 1.0f : 0.0f);
    setParamValue ("portamento", preset.portamento);
    setParamValue ("mode", static_cast<float> (preset.mode));
    setParamValue ("bendRange", static_cast<float> (preset.bendRange));
    setParamValue ("cutoff", preset.cutoff);
    setParamValue ("resonance", preset.resonance);
    setParamValue ("subDrive", preset.subDrive);
    setParamValue ("release", preset.release);
    setParamValue ("outputGain", preset.outputGain);
}

int MorphiusAudioProcessor::getCurrentProgram()
{
    return static_cast<int> (std::lround (pPresetIndex->load (std::memory_order_relaxed)));
}

void MorphiusAudioProcessor::setCurrentProgram (int index)
{
    applyPreset (index);
}

const juce::String MorphiusAudioProcessor::getProgramName (int index)
{
    const int idx = std::clamp (index, 0, static_cast<int> (kPresets.size()) - 1);
    return kPresets[static_cast<size_t> (idx)].name;
}

void MorphiusAudioProcessor::getStateInformation (juce::MemoryBlock& destData)
{
    auto state = apvts.copyState();
    std::unique_ptr<juce::XmlElement> xml (state.createXml());
    copyXmlToBinary (*xml, destData);
}

void MorphiusAudioProcessor::setStateInformation (const void* data, int sizeInBytes)
{
    std::unique_ptr<juce::XmlElement> xmlState (getXmlFromBinary (data, sizeInBytes));
    if (xmlState != nullptr && xmlState->hasTagName (apvts.state.getType()))
        apvts.replaceState (juce::ValueTree::fromXml (*xmlState));
}

juce::AudioProcessorEditor* MorphiusAudioProcessor::createEditor()
{
    return new MorphiusAudioProcessorEditor (*this);
}

juce::AudioProcessor* JUCE_CALLTYPE createPluginFilter()
{
    return new MorphiusAudioProcessor();
}

