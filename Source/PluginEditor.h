#pragma once

#include <atomic>
#include <optional>
#include <juce_audio_processors/juce_audio_processors.h>
#include <juce_gui_extra/juce_gui_extra.h>
#include "PluginProcessor.h"

class MorphiusAudioProcessorEditor final : public juce::AudioProcessorEditor,
                                           private juce::AudioProcessorValueTreeState::Listener,
                                           private juce::Timer
{
public:
    explicit MorphiusAudioProcessorEditor (MorphiusAudioProcessor&);
    ~MorphiusAudioProcessorEditor() override;

    void paint (juce::Graphics&) override;
    void resized() override;

private:
    void timerCallback() override;
    void parameterChanged (const juce::String& parameterID, float newValue) override;

    std::optional<juce::WebBrowserComponent::Resource> handleResourceRequest (const juce::String& url) const;
    juce::File resolveUiDirectory() const;
    juce::var buildParamSnapshot() const;
    void pushParamUpdate();

    MorphiusAudioProcessor& audioProcessor;
    juce::File uiRootDir;
    std::unique_ptr<juce::WebBrowserComponent> webView;
    std::atomic<bool> paramsDirty { false };

    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR (MorphiusAudioProcessorEditor)
};

