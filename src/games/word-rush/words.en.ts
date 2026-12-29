// Add words freely: one per line. Duplicates and blank lines are removed automatically.
const RAW = `
Dog
Cat
Elephant
Giraffe
Penguin
Crocodile
Bat
Hedgehog
Squirrel
Moose
Kangaroo
Octopus
Shark
Dolphin
Butterfly
Spider
Snail
Owl
Parrot
Zebra
Lion
Tiger
Monkey
Camel
Horse
Cow
Pig
Sheep
Chicken
Duck
Frog
Turtle
Rabbit
Mouse
Bee
Ant
Whale
Jellyfish
Peacock
Polar bear
Pizza
Hamburger
Pancake
Spaghetti
Ice cream
Popcorn
Chocolate
Banana
Strawberry
Watermelon
Pineapple
Carrot
Potato
Onion
Garlic
Cheese
Bread
Butter
Egg
Honey
Sandwich
Soup
Sushi
Taco
Birthday cake
Cookie
Doughnut
Lemon
Apple
Coffee
Tea
Milk
Orange juice
Ketchup
Salt
Pepper
Hot dog
Breakfast
Picnic
Barbecue
Toothbrush
Umbrella
Bicycle
Car
Train
Airplane
Helicopter
Submarine
Rocket
Boat
Bus
Tractor
Motorcycle
Skateboard
Scooter
Elevator
Escalator
Ladder
Hammer
Scissors
Pencil
Eraser
Backpack
Suitcase
Wallet
Key
Lock
Clock
Mirror
Candle
Lamp
Pillow
Blanket
Bed
Sofa
Refrigerator
Oven
Microwave
Kettle
Frying pan
Fork
Spoon
Knife
Plate
Bathtub
Shower
Towel
Soap
Shampoo
Hairdryer
Vacuum cleaner
Washing machine
Telephone
Computer
Keyboard
Television
Remote control
Camera
Headphones
Battery
Charger
Robot
Drone
Video game
Glasses
Sunglasses
Hat
Scarf
Gloves
Boots
Sneakers
Socks
Pajamas
Raincoat
Swimsuit
Wedding dress
Crown
Necklace
Ring
Watch
Doctor
Nurse
Teacher
Firefighter
Police officer
Pilot
Astronaut
Chef
Farmer
Dentist
Hairdresser
Plumber
Journalist
Magician
Clown
Pirate
Knight
Princess
King
Queen
Wizard
Witch
Vampire
Ghost
Zombie
Superhero
Dragon
Unicorn
Mermaid
Giant
Elf
Santa Claus
Snowman
Beach
Mountain
Forest
Desert
Island
Volcano
Waterfall
River
Lake
Ocean
Cave
Jungle
Glacier
Rainbow
Thunderstorm
Snow
Rain
Fog
Sunshine
Wind
Earthquake
Tornado
Moon
Star
Planet
Sun
Comet
Galaxy
Hospital
School
Library
Museum
Airport
Train station
Supermarket
Restaurant
Cinema
Theater
Zoo
Castle
Lighthouse
Church
Bridge
Tunnel
Playground
Swimming pool
Gym
Prison
Farm
Camping
Hotel
Football
Basketball
Tennis
Golf
Skiing
Ice hockey
Swimming
Running
Boxing
Yoga
Chess
Bowling
Surfing
Fishing
Dancing
Karaoke
Hide and seek
Jigsaw puzzle
Trampoline
Rollercoaster
Carousel
Fireworks
Balloon
Kite
Sandcastle
Christmas tree
Easter egg
Halloween
Wedding
Birthday
Vacation
Party
Concert
Guitar
Piano
Drum
Violin
Trumpet
Microphone
Orchestra
Painting
Photograph
Statue
Tattoo
Comic book
Fairy tale
Newspaper
Dictionary
Map
Compass
Treasure
Pyramid
Dinosaur
Fossil
Time machine
Spaceship
Alien
Magnet
Microscope
Telescope
Thermometer
Calculator
Recycling
Garbage truck
Traffic light
Parking lot
Speed bump
Passport
Ticket
Money
Piggy bank
Credit card
Gift
Wrapping paper
Envelope
Stamp
Postcard
Calendar
Alarm clock
Homework
Exam
Graduation
Diploma
Snoring
Sneezing
Hiccups
Yawning
Tickling
Whistling
Juggling
Daydream
Nightmare
Sleepwalking
Selfie
Password
Emoji
Podcast
Wi-Fi
Cloud
Shadow
Echo
Bubble
Sandpaper
Glue
Tape
Paperclip
Stapler
Rubber band
Toilet paper
Toothpaste
Band-aid
Ambulance
Fire extinguisher
Seatbelt
Helmet
Parachute
Hot air balloon
Sailboat
Anchor
Fishing rod
Tent
Sleeping bag
Campfire
Marshmallow
Flashlight
Spider web
Bird's nest
Beehive
Mushroom
Cactus
Sunflower
Rose
Pine cone
Acorn
Leaf
Garden
Lawn mower
Wheelbarrow
Scarecrow
Haunted house
Treasure map
Message in a bottle
`;

export const WORDS: string[] = [...new Set(RAW.split('\n').map((w) => w.trim()).filter(Boolean))];
