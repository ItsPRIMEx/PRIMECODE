# Packaging

`package.json` here is the electron-builder configuration used to produce
`Prime-Code-Setup-2.2.20.exe`.

Known gap: the original build used a custom NSIS include at `build/installer.nsh`.
That file was not part of the installed package and is not included. Remove the
`nsis.include` entry, or supply your own include, before repacking.
