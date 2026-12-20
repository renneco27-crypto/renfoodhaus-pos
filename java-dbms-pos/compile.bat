@echo off
if not exist out mkdir out
javac -cp "lib\mysql-connector-j-8.4.0.jar" -d out src\com\renfoodhaus\*.java src\com\renfoodhaus\db\*.java src\com\renfoodhaus\dao\*.java src\com\renfoodhaus\ui\*.java
if %errorlevel%==0 (
  echo BUILD OK! Run run.bat to start the app.
) else (
  echo BUILD FAILED.
)
