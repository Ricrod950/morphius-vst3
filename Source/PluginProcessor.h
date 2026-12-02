#pragma once

#include <juce_audio_processors/juce_audio_processors.h>
#include <juce_audio_utils/juce_audio_utils.h>
#include "SynthEngine.h"

class MorphiusAudioProcessor final : public juce::AudioProcessor
{
public:
    MorphiusAudioProcessor();
    ~MorphiusAudioProcessor() override = default;

    void prepareToPlay (double sampleRate, int samplesPerBlock) override;
    void releaseResources() override;
    bool isBusesLayoutSupported (const BusesLayout& layouts) const override;
    void processBlock (juce::AudioBuffer<float>&, juce::MidiBuffer&) override;

    juce::AudioProcessorEditor* createEditor() override;
    bool hasEditor() const override { return true; }

    const juce::String getName() const override { return JucePlugin_Name; }
    bool acceptsMidi() const override { return true; }
    bool producesMidi() const override { return false; }
    bool isMidiEffect() const override { return false; }
    double getTailLengthSeconds() const override { return 1.8; }

    int getNumPrograms() override { return 6; }
    int getCurrentProgram() override;
    void setCurrentProgram (int index) override;
    const juce::String getProgramName (int index) override;
    void changeProgramName (int, const juce::String&) override {}

    void getStateInformation (juce::MemoryBlock& destData) override;
    void setStateInformation (const void* data, int sizeInBytes) override;

    void injectUiMidiNote (bool isNoteOn, int midiNote, float velocity);
    void applyPreset (int index);

    juce::AudioProcessorValueTreeState apvts;
    morphius::VisualTelemetry telemetry;
    std::atomic<float> livePitchWheel { 0.0f };
    std::atomic<float> liveModWheel { 0.0f };

private:
    static juce::AudioProcessorValueTreeState::ParameterLayout createParameterLayout();
    morphius::SynthParams readCurrentParams() const;

    morphius::SynthEngine synth;
    juce::MidiMessageCollector uiMidiCollector;

    std::atomic<float>* pMonoLegato = nullptr;
    std::atomic<float>* pPortamento = nullptr;
    std::atomic<float>* pMode = nullptr;
    std::atomic<float>* pBendRange = nullptr;
    std::atomic<float>* pPitchWheel = nullptr;
    std::atomic<float>* pModWheel = nullptr;
    std::atomic<float>* pCutoff = nullptr;
    std::atomic<float>* pResonance = nullptr;
    std::atomic<float>* pSubDrive = nullptr;
    std::atomic<float>* pRelease = nullptr;
    std::atomic<float>* pOutputGain = nullptr;
    std::atomic<float>* pPresetIndex = nullptr;

    float midiPitchWheelOffset = 0.0f;
    bool hasMidiModOverride = false;
    float midiModWheelVal = 0.0f;

    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR (MorphiusAudioProcessor)
};

