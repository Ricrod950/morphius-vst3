cmake_minimum_required(VERSION 3.22)

if(POLICY CMP0091)
    cmake_policy(SET CMP0091 NEW)
endif()
set(CMAKE_MSVC_RUNTIME_LIBRARY "MultiThreaded$<$<CONFIG:Debug>:Debug>")

project(Morphius VERSION 1.0.0 LANGUAGES C CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

if(WIN32)
    set(WEBVIEW2_VERSION "1.0.1901.177")
    set(WEBVIEW2_ROOT "${CMAKE_BINARY_DIR}/webview2")
    set(WEBVIEW2_PKG_DIR "${WEBVIEW2_ROOT}/Microsoft.Web.WebView2.${WEBVIEW2_VERSION}")
    if(NOT EXISTS "${WEBVIEW2_PKG_DIR}/build/native/include/WebView2.h")
        message(STATUS "Downloading Microsoft.Web.WebView2 ${WEBVIEW2_VERSION} NuGet package...")
        file(DOWNLOAD
            "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/${WEBVIEW2_VERSION}/microsoft.web.webview2.${WEBVIEW2_VERSION}.nupkg"
            "${CMAKE_BINARY_DIR}/webview2.nupkg"
            STATUS WEBVIEW2_DL_STATUS
            SHOW_PROGRESS
        )
        list(GET WEBVIEW2_DL_STATUS 0 WEBVIEW2_DL_CODE)
        if(NOT WEBVIEW2_DL_CODE EQUAL 0)
            message(FATAL_ERROR "Failed to download WebView2 NuGet package: ${WEBVIEW2_DL_STATUS}")
        endif()
        file(MAKE_DIRECTORY "${WEBVIEW2_PKG_DIR}")
        file(ARCHIVE_EXTRACT
            INPUT "${CMAKE_BINARY_DIR}/webview2.nupkg"
            DESTINATION "${WEBVIEW2_PKG_DIR}"
        )
    endif()
    set(JUCE_WEBVIEW2_PACKAGE_LOCATION "${WEBVIEW2_ROOT}" CACHE PATH "Path containing Microsoft.Web.WebView2 package directory" FORCE)
endif()

include(FetchContent)
FetchContent_Declare(
    JUCE
    GIT_REPOSITORY https://github.com/juce-framework/JUCE.git
    GIT_TAG 8.0.4
    GIT_SHALLOW TRUE
)
FetchContent_MakeAvailable(JUCE)

juce_add_plugin(Morphius
    COMPANY_NAME "RMUSIC"
    COMPANY_COPYRIGHT "All Rights Reserved - DJ Morphius VST Designed by RMUSIC"
    DESCRIPTION "DJ Morphius VST - Designed by RMUSIC (All Rights Reserved)"
    BUNDLE_ID "com.rmusic.djmorphiusvst"
    IS_SYNTH TRUE
    NEEDS_MIDI_INPUT TRUE
    NEEDS_MIDI_OUTPUT FALSE
    IS_MIDI_EFFECT FALSE
    EDITOR_WANTS_KEYBOARD_FOCUS TRUE
    COPY_PLUGIN_AFTER_BUILD FALSE
    PLUGIN_MANUFACTURER_CODE Rmsc
    PLUGIN_CODE Mrp2
    FORMATS VST3 Standalone
    PRODUCT_NAME "DJ Morphius VST"
    NEEDS_WEB_BROWSER TRUE
    NEEDS_WEBVIEW2 TRUE
    VST3_CATEGORIES "Instrument" "Synth"
)

target_sources(Morphius
    PRIVATE
        Source/PluginProcessor.cpp
        Source/PluginProcessor.h
        Source/PluginEditor.cpp
        Source/PluginEditor.h
        Source/SynthEngine.h
)

target_compile_definitions(Morphius
    PUBLIC
        JUCE_WEB_BROWSER=1
        JUCE_USE_CURL=0
        JUCE_VST3_CAN_REPLACE_VST2=0
        JUCE_DISPLAY_SPLASH_SCREEN=0
        $<$<PLATFORM_ID:Windows>:JUCE_USE_WIN_WEBVIEW2=1>
        $<$<PLATFORM_ID:Windows>:JUCE_USE_WIN_WEBVIEW2_WITH_STATIC_LINKING=1>
)

target_link_libraries(Morphius
    PRIVATE
        juce::juce_audio_utils
        juce::juce_audio_processors
        juce::juce_dsp
        juce::juce_gui_extra
    PUBLIC
        juce::juce_recommended_config_flags
        juce::juce_recommended_lto_flags
        juce::juce_recommended_warning_flags
)

set(MORPHIUS_UI_DIST "${CMAKE_SOURCE_DIR}/ui/dist")

if(TARGET Morphius_VST3)
    add_custom_command(TARGET Morphius_VST3 POST_BUILD
        COMMAND ${CMAKE_COMMAND} -E make_directory "$<TARGET_FILE_DIR:Morphius_VST3>/../Resources/ui"
        COMMAND ${CMAKE_COMMAND} -E copy_directory "${MORPHIUS_UI_DIST}" "$<TARGET_FILE_DIR:Morphius_VST3>/../Resources/ui"
        COMMENT "Copying Morphius Web UI assets into VST3 bundle Resources/ui"
    )
endif()

if(TARGET Morphius_Standalone)
    add_custom_command(TARGET Morphius_Standalone POST_BUILD
        COMMAND ${CMAKE_COMMAND} -E make_directory "$<TARGET_FILE_DIR:Morphius_Standalone>/Resources/ui"
        COMMAND ${CMAKE_COMMAND} -E copy_directory "${MORPHIUS_UI_DIST}" "$<TARGET_FILE_DIR:Morphius_Standalone>/Resources/ui"
        COMMENT "Copying Morphius Web UI assets into Standalone Resources/ui"
    )
endif()

